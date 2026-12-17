import { Readable } from 'node:stream'
import { and, asc, desc, eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { streamSSE } from 'hono/streaming'
import { getDb } from '../db/index.js'
import {
  chapters,
  chapterVersions,
  coverCandidates,
  errataItems,
  materials,
  proofreadJobs,
  works,
} from '../db/schema.js'
import { countWords, createBlankWorkForUser, genId } from '../db/seed.js'
import { getOrCreateSessionUser } from '../services/auth.js'
import {
  buildBookPrintHtml,
  buildServerAnnotatedHtml,
  createDeliverablesZipStream,
} from '../services/exporter.js'
import { generateChapterIllustration, generateWorkCovers } from '../services/imageGen.js'
import { generateOutlineStream, parseOutlineToStructure, proofreadChapterText, runComposeAi } from '../services/llm.js'
import { detectDuplicate, parseMaterialFile } from '../services/parser.js'
import { saveUploadedBuffer } from '../services/storage.js'
import { synthesizeChapterAudio } from '../services/tts.js'

const worksRoutes = new Hono()

function parseJsonArray(raw: string): string[] {
  try {
    const arr = JSON.parse(raw)
    return Array.isArray(arr) ? arr.map(String) : []
  } catch {
    return []
  }
}

async function getOwnedWork(workId: string, userId: string) {
  const db = getDb()
  const [work] = await db
    .select()
    .from(works)
    .where(and(eq(works.id, workId), eq(works.userId, userId)))
    .limit(1)
  return work ?? null
}

async function hydrateWork(workId: string) {
  const db = getDb()
  const [work] = await db.select().from(works).where(eq(works.id, workId)).limit(1)
  if (!work) return null

  const [matRows, chRows, verRows, coverRows, jobRows] = await Promise.all([
    db.select().from(materials).where(eq(materials.workId, workId)).orderBy(asc(materials.createdAt)),
    db.select().from(chapters).where(eq(chapters.workId, workId)).orderBy(asc(chapters.sortOrder)),
    db.select().from(chapterVersions).where(eq(chapterVersions.workId, workId)).orderBy(desc(chapterVersions.createdAt)),
    db.select().from(coverCandidates).where(eq(coverCandidates.workId, workId)).orderBy(asc(coverCandidates.key)),
    db.select().from(proofreadJobs).where(eq(proofreadJobs.workId, workId)).orderBy(desc(proofreadJobs.createdAt)).limit(1),
  ])

  const latestJob = jobRows[0] ?? null
  const errRows = latestJob
    ? await db.select().from(errataItems).where(eq(errataItems.jobId, latestJob.id))
    : []

  const versionsByChapter: Record<
    string,
    Array<{ id: string; label: string; time: string; note: string; html: string }>
  > = {}
  for (const v of verRows) {
    if (!versionsByChapter[v.chapterId]) versionsByChapter[v.chapterId] = []
    versionsByChapter[v.chapterId].push({
      id: v.id,
      label: v.label,
      time: new Date(v.createdAt).toLocaleString('zh-CN', { hour12: false }).slice(0, 16),
      note: v.note,
      html: v.contentHtml,
    })
  }

  return {
    work: {
      id: work.id,
      title: work.title,
      author: work.author,
      authorRole: work.authorRole,
      template: work.template,
      theme: work.theme,
      draft: work.draft,
      shareCode: work.shareCode,
      hasSharePin: Boolean(work.sharePin),
      outlineStep: (work.outlineStep === 2 ? 2 : 1) as 1 | 2,
      outlineConfirmed: work.outlineConfirmed,
      selectedCoverId: work.selectedCoverId,
      voicePreset: work.voicePreset,
      pdfConfirmedAt: work.pdfConfirmedAt,
      outlineSummary: work.outlineSummary || '',
      outlineSuggestions: parseJsonArray(work.outlineSuggestionsJson),
      updatedAt: work.updatedAt,
    },
    materials: matRows.map((m) => ({
      id: m.id,
      title: m.title,
      date: m.date,
      words: m.words,
      source: m.source,
      filename: m.filename,
      content: m.content,
      tags: parseJsonArray(m.tagsJson),
      customTags: parseJsonArray(m.customTagsJson),
      recycled: m.recycled,
      duplicated: m.duplicated,
      chapterId: m.chapterId || undefined,
      authorized: m.authorized,
    })),
    chapters: chRows.map((ch) => ({
      id: ch.id,
      sortOrder: ch.sortOrder,
      no: ch.no,
      title: ch.title,
      intro: ch.intro,
      contentHtml: ch.contentHtml,
      composeMode: ch.composeMode as 'original' | 'assist' | 'create',
      words: ch.words,
      illustration: ch.illustrationLabel,
      illustrationImg: ch.illustrationUrl,
      illustrationIsAi: ch.illustrationIsAi,
      plannedSections: parseJsonArray(ch.plannedSectionsJson),
      audio: {
        duration: ch.audioDuration || '00:00',
        status: (ch.audioStatus === 'ready' ? 'ready' : 'pending') as 'ready' | 'pending',
        url: ch.audioUrl || '',
      },
    })),
    versionsByChapter,
    proofread: latestJob
      ? {
          id: latestJob.id,
          phase: (latestJob.status === 'running' || latestJob.status === 'done'
            ? latestJob.status
            : 'idle') as 'idle' | 'running' | 'done',
          progress: latestJob.progress,
          currentChapter: latestJob.currentChapter,
          errorMessage: latestJob.errorMessage,
        }
      : { id: null, phase: 'idle' as const, progress: 0, currentChapter: '', errorMessage: null },
    errata: errRows.map((e) => ({
      id: e.id,
      chapter: e.chapter,
      location: e.location,
      type: e.type,
      quote: e.quote,
      suggestion: e.suggestion,
      status: e.status as 'pending' | 'accepted' | 'ignored',
    })),
    covers: coverRows.map((cov) => ({
      id: cov.key,
      dbId: cov.id,
      name: cov.name,
      desc: cov.desc,
      palette: parseJsonArray(cov.paletteJson),
      img: cov.imageUrl,
      isAi: cov.isAi,
    })),
  }
}

/* ── 作品列表与 CRUD ──────────────────────────────────────── */

worksRoutes.get('/', async (c) => {
  const user = await getOrCreateSessionUser(c)
  const db = getDb()
  const list = await db
    .select()
    .from(works)
    .where(eq(works.userId, user.id))
    .orderBy(desc(works.updatedAt))

  const summaries = await Promise.all(
    list.map(async (w) => {
      const [mats, chs, covs] = await Promise.all([
        db.select().from(materials).where(eq(materials.workId, w.id)),
        db.select().from(chapters).where(eq(chapters.workId, w.id)),
        db.select().from(coverCandidates).where(eq(coverCandidates.workId, w.id)),
      ])
      const activeMats = mats.filter((m) => !m.recycled)
      const totalWords =
        chs.reduce((s, ch) => s + ch.words, 0) ||
        activeMats.reduce((s, m) => s + m.words, 0)
      const selectedCover = covs.find((cv) => cv.key === w.selectedCoverId) || covs[0]
      return {
        id: w.id,
        title: w.title,
        author: w.author,
        authorRole: w.authorRole,
        template: w.template,
        theme: w.theme,
        draft: w.draft,
        shareCode: w.shareCode,
        coverUrl: selectedCover?.imageUrl || './images/cover-red.jpg',
        stats: {
          articles: activeMats.length,
          wordsNum: totalWords,
          chapters: chs.length,
          audioReady: chs.filter((ch) => ch.audioStatus === 'ready').length,
        },
        updatedAt: w.updatedAt,
      }
    })
  )

  return c.json({ works: summaries })
})

worksRoutes.post('/', async (c) => {
  const user = await getOrCreateSessionUser(c)
  const body = (await c.req.json().catch(() => ({}))) as {
    title?: string
    template?: string
    author?: string
    authorRole?: string
    theme?: string
  }
  const title = (body.title || '').trim()
  if (!title) return c.json({ error: '请输入作品名称' }, 400)

  const workId = await createBlankWorkForUser(user.id, {
    title,
    template: body.template || '个人回忆录',
    author: body.author || user.displayName,
    authorRole: body.authorRole,
    theme: body.theme,
  })

  const full = await hydrateWork(workId)
  return c.json(full, 201)
})

worksRoutes.get('/:workId', async (c) => {
  const user = await getOrCreateSessionUser(c)
  const owned = await getOwnedWork(c.req.param('workId'), user.id)
  if (!owned) return c.json({ error: '作品不存在或无权限访问' }, 404)
  const full = await hydrateWork(owned.id)
  return c.json(full)
})

worksRoutes.patch('/:workId', async (c) => {
  const user = await getOrCreateSessionUser(c)
  const owned = await getOwnedWork(c.req.param('workId'), user.id)
  if (!owned) return c.json({ error: '作品不存在或无权限访问' }, 404)

  const body = (await c.req.json().catch(() => ({}))) as Partial<{
    title: string
    author: string
    authorRole: string
    template: string
    theme: string
    outlineStep: number
    outlineConfirmed: boolean
    selectedCoverId: string
    voicePreset: string
    pdfConfirmedAt: string | null
    sharePin: string | null
  }>

  const patch: Record<string, unknown> = { updatedAt: new Date() }
  if (typeof body.title === 'string' && body.title.trim()) patch.title = body.title.trim()
  if (typeof body.author === 'string') patch.author = body.author.trim()
  if (typeof body.authorRole === 'string') patch.authorRole = body.authorRole.trim()
  if (typeof body.template === 'string') patch.template = body.template.trim()
  if (typeof body.theme === 'string') patch.theme = body.theme.trim()
  if (body.outlineStep === 1 || body.outlineStep === 2) patch.outlineStep = body.outlineStep
  if (typeof body.outlineConfirmed === 'boolean') patch.outlineConfirmed = body.outlineConfirmed
  if (typeof body.selectedCoverId === 'string') patch.selectedCoverId = body.selectedCoverId
  if (typeof body.voicePreset === 'string') patch.voicePreset = body.voicePreset
  if (body.pdfConfirmedAt !== undefined) patch.pdfConfirmedAt = body.pdfConfirmedAt
  if (body.sharePin !== undefined) patch.sharePin = body.sharePin ? body.sharePin.trim() : null

  const db = getDb()
  await db.update(works).set(patch).where(eq(works.id, owned.id))
  const full = await hydrateWork(owned.id)
  return c.json(full)
})

worksRoutes.delete('/:workId', async (c) => {
  const user = await getOrCreateSessionUser(c)
  const owned = await getOwnedWork(c.req.param('workId'), user.id)
  if (!owned) return c.json({ error: '作品不存在或无权限访问' }, 404)
  const db = getDb()
  await db.delete(works).where(eq(works.id, owned.id))
  return c.json({ ok: true })
})

/* ── Step 1: 素材真实上传、更新与导出 ─────────────────────── */

worksRoutes.post('/:workId/materials/upload', async (c) => {
  const user = await getOrCreateSessionUser(c)
  const owned = await getOwnedWork(c.req.param('workId'), user.id)
  if (!owned) return c.json({ error: '作品不存在' }, 404)

  const form = await c.req.formData()
  const files = form.getAll('files').filter((x): x is File => x instanceof File)
  if (!files.length) {
    const single = form.get('file')
    if (single instanceof File) files.push(single)
  }
  if (!files.length) return c.json({ error: '请选择至少一个文件' }, 400)

  const db = getDb()
  const existing = await db.select().from(materials).where(eq(materials.workId, owned.id))
  const existingPool = existing.map((m) => ({ title: m.title, content: m.content }))
  const today = new Date().toISOString().slice(0, 10)

  const created = []
  for (const file of files) {
    if (file.size > 20 * 1024 * 1024) {
      return c.json({ error: `文件 ${file.name} 超过 20MB 限制` }, 400)
    }
    const buffer = Buffer.from(await file.arrayBuffer())
    const parsed = await parseMaterialFile(file.name, buffer)
    const ext = file.name.split('.').pop() || 'txt'
    const stored = await saveUploadedBuffer(owned.id, 'materials', ext, buffer)
    const duplicated = detectDuplicate(parsed.title, parsed.content, existingPool)
    existingPool.push({ title: parsed.title, content: parsed.content })

    const matId = genId('mat')
    await db.insert(materials).values({
      id: matId,
      workId: owned.id,
      title: parsed.title,
      date: today,
      words: parsed.words,
      source: parsed.source,
      filename: file.name,
      storagePath: stored.relativePath,
      content: parsed.content,
      tagsJson: JSON.stringify(parsed.tags),
      customTagsJson: '[]',
      recycled: false,
      duplicated,
      chapterId: null,
      authorized: true,
    })

    created.push({
      id: matId,
      title: parsed.title,
      date: today,
      words: parsed.words,
      source: parsed.source,
      filename: file.name,
      content: parsed.content,
      tags: parsed.tags,
      customTags: [],
      recycled: false,
      duplicated,
      authorized: true,
    })
  }

  await db.update(works).set({ updatedAt: new Date() }).where(eq(works.id, owned.id))
  return c.json({ materials: created }, 201)
})

worksRoutes.patch('/:workId/materials/:matId', async (c) => {
  const user = await getOrCreateSessionUser(c)
  const owned = await getOwnedWork(c.req.param('workId'), user.id)
  if (!owned) return c.json({ error: '作品不存在' }, 404)

  const matId = c.req.param('matId')
  const db = getDb()
  const [mat] = await db
    .select()
    .from(materials)
    .where(and(eq(materials.id, matId), eq(materials.workId, owned.id)))
    .limit(1)
  if (!mat) return c.json({ error: '稿件不存在' }, 404)

  const body = (await c.req.json().catch(() => ({}))) as {
    recycled?: boolean
    addCustomTag?: string
    chapterId?: string | null
  }
  const patch: Record<string, unknown> = {}
  if (typeof body.recycled === 'boolean') patch.recycled = body.recycled
  if (body.chapterId !== undefined) patch.chapterId = body.chapterId
  if (typeof body.addCustomTag === 'string' && body.addCustomTag.trim()) {
    const existing = parseJsonArray(mat.customTagsJson)
    const tag = body.addCustomTag.trim()
    if (!existing.includes(tag)) {
      patch.customTagsJson = JSON.stringify([...existing, tag])
    }
  }

  if (Object.keys(patch).length) {
    await db.update(materials).set(patch).where(eq(materials.id, mat.id))
  }
  return c.json({ ok: true })
})

worksRoutes.delete('/:workId/materials/:matId', async (c) => {
  const user = await getOrCreateSessionUser(c)
  const owned = await getOwnedWork(c.req.param('workId'), user.id)
  if (!owned) return c.json({ error: '作品不存在' }, 404)

  const db = getDb()
  await db
    .delete(materials)
    .where(and(eq(materials.id, c.req.param('matId')), eq(materials.workId, owned.id)))
  await db.update(works).set({ updatedAt: new Date() }).where(eq(works.id, owned.id))
  return c.json({ ok: true })
})

worksRoutes.get('/:workId/materials/:matId/export', async (c) => {
  const user = await getOrCreateSessionUser(c)
  const owned = await getOwnedWork(c.req.param('workId'), user.id)
  if (!owned) return c.json({ error: '作品不存在' }, 404)

  const db = getDb()
  const [mat] = await db
    .select()
    .from(materials)
    .where(and(eq(materials.id, c.req.param('matId')), eq(materials.workId, owned.id)))
    .limit(1)
  if (!mat) return c.json({ error: '稿件不存在' }, 404)

  const filename = encodeURIComponent(`${mat.title}.txt`)
  return new Response(`${mat.title}\n日期：${mat.date}｜字数：${mat.words}\n\n${mat.content}`, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Disposition': `attachment; filename*=UTF-8''${filename}`,
    },
  })
})

/* ── Step 2: 目录策划（SSE 流式大纲 + 章节保存排序） ──────── */

worksRoutes.post('/:workId/outline/stream', async (c) => {
  const user = await getOrCreateSessionUser(c)
  const owned = await getOwnedWork(c.req.param('workId'), user.id)
  if (!owned) return c.json({ error: '作品不存在' }, 404)

  const body = (await c.req.json().catch(() => ({}))) as {
    mode?: string
    direction?: string
    prompt?: string
  }

  const db = getDb()
  const matRows = await db.select().from(materials).where(eq(materials.workId, owned.id))
  const modeStr = body.mode || '参考书稿写作'
  const isThemeMode = modeStr.includes('主题')
  const topicText = `${body.prompt || ''} ${body.direction || ''}`.trim()
  // 在「输入主题生成」模式下，若当前仍是预置苏州示范作品且新主题与苏州无关，不混入旧苏州示范素材
  const skipUnrelatedSeed =
    isThemeMode &&
    !owned.draft &&
    owned.title.includes('苏州') &&
    topicText.length > 0 &&
    !topicText.includes('苏州')

  const outlineMaterials = skipUnrelatedSeed
    ? []
    : matRows
        .filter((m) => !m.recycled)
        .map((m) => ({
          title: m.title,
          date: m.date,
          words: m.words,
          tags: [...parseJsonArray(m.tagsJson), ...parseJsonArray(m.customTagsJson)],
        }))

  return streamSSE(c, async (stream) => {
    const abortCtrl = new AbortController()
    stream.onAbort(() => abortCtrl.abort())

    try {
      const result = await generateOutlineStream(
        {
          workTitle: owned.title,
          template: owned.template,
          mode: modeStr,
          direction: body.direction || '时代变迁与人物叙事',
          prompt: body.prompt,
          materials: outlineMaterials,
        },
        async (delta) => {
          await stream.writeSSE({ event: 'chunk', data: JSON.stringify({ delta }) })
        },
        abortCtrl.signal
      )
      await stream.writeSSE({
        event: 'done',
        data: JSON.stringify({ provider: result.provider, length: result.text.length }),
      })
    } catch (err) {
      await stream.writeSSE({
        event: 'error',
        data: JSON.stringify({ error: (err as Error).message || '大纲生成失败' }),
      })
    }
  })
})

worksRoutes.post('/:workId/outline/apply', async (c) => {
  const user = await getOrCreateSessionUser(c)
  const owned = await getOwnedWork(c.req.param('workId'), user.id)
  if (!owned) return c.json({ error: '作品不存在' }, 404)

  const body = (await c.req.json().catch(() => ({}))) as {
    outlineText?: string
    mode?: string
    composeMode?: 'original' | 'assist' | 'create'
    direction?: string
    prompt?: string
    saveAsNewWork?: boolean
  }
  const outlineText = (body.outlineText || '').trim()
  if (!outlineText) return c.json({ error: '大纲内容为空' }, 400)

  const parsed = await parseOutlineToStructure(outlineText, owned.title)
  const db = getDb()
  const isThemeMode = (body.mode || '').includes('主题')
  const defaultComposeMode = body.composeMode || (isThemeMode ? 'create' : 'assist')
  const topicText = (body.prompt || body.direction || '').trim()

  const oldChapters = await db
    .select()
    .from(chapters)
    .where(eq(chapters.workId, owned.id))
    .orderBy(asc(chapters.sortOrder))
  const existingWrittenWords = oldChapters.reduce((sum, ch) => sum + (ch.words || 0), 0)

  // 若在已有成稿的作品内使用「输入主题生成」新选题，默认另存为新作品，避免覆盖原作品
  const shouldCreateNewWork =
    body.saveAsNewWork === true ||
    (body.saveAsNewWork !== false &&
      isThemeMode &&
      existingWrittenWords >= 200 &&
      Boolean(parsed.suggestedTitle) &&
      parsed.suggestedTitle !== owned.title)

  let targetWorkId = owned.id
  if (shouldCreateNewWork) {
    const newTitle = parsed.suggestedTitle || topicText.slice(0, 24) || '未命名新作品'
    targetWorkId = await createBlankWorkForUser(user.id, {
      title: newTitle,
      template: owned.template,
      author: owned.author,
      authorRole: owned.authorRole,
      theme: topicText || owned.theme,
    })
  }

  // 更新目标作品元数据（重置过期的确认/审校/PDF状态）
  const workPatch: Record<string, unknown> = {
    outlineStep: 2,
    outlineConfirmed: false,
    pdfConfirmedAt: null,
    outlineSummary: parsed.editorialSummary,
    outlineSuggestionsJson: JSON.stringify(parsed.editorialSuggestions),
    updatedAt: new Date(),
  }
  if (isThemeMode && topicText) {
    workPatch.theme = topicText
    if (!shouldCreateNewWork && parsed.suggestedTitle && parsed.suggestedTitle !== owned.title) {
      workPatch.title = parsed.suggestedTitle
    }
  }
  await db.update(works).set(workPatch).where(eq(works.id, targetWorkId))

  if (parsed.chapters.length > 0) {
    // 章节结构重建时清理已过期的旧审校任务与批注（级联删除 errata_items）
    await db.delete(proofreadJobs).where(eq(proofreadJobs.workId, targetWorkId))
    const oldByTitle = shouldCreateNewWork ? new Map() : new Map(oldChapters.map((ch) => [ch.title, ch]))
    const fallbackIlls = [
      './images/ill-canal.jpg',
      './images/ill-pingtan.jpg',
      './images/ill-city.jpg',
      './images/ill-market.jpg',
      './images/ill-garden.jpg',
    ]

    // 删除目标作品旧章节并写入新解析出的真实章节
    await db.delete(chapters).where(eq(chapters.workId, targetWorkId))

    const newChapterIds: Array<{ id: string; title: string; plannedSections: string[] }> = []
    for (let i = 0; i < parsed.chapters.length; i++) {
      const ch = parsed.chapters[i]
      const matchedOld = oldByTitle.get(ch.title)
      const newId = genId('ch')
      newChapterIds.push({ id: newId, title: ch.title, plannedSections: ch.plannedSections })

      await db.insert(chapters).values({
        id: newId,
        workId: targetWorkId,
        sortOrder: i,
        no: ch.no,
        title: ch.title,
        intro: ch.intro,
        contentHtml: matchedOld ? matchedOld.contentHtml : '',
        composeMode: defaultComposeMode,
        words: matchedOld ? matchedOld.words : 0,
        illustrationLabel: ch.title.slice(0, 6),
        illustrationUrl: matchedOld?.illustrationUrl || fallbackIlls[i % fallbackIlls.length],
        illustrationIsAi: matchedOld?.illustrationIsAi ?? false,
        audioStatus: 'pending',
        audioUrl: '',
        audioDuration: '00:00',
        plannedSectionsJson: JSON.stringify(ch.plannedSections),
      })
    }

    // 仅在原位更新时重新归属目标作品的素材（另存为新作品时保持素材纯净）
    if (!shouldCreateNewWork) {
      const matRows = await db.select().from(materials).where(eq(materials.workId, targetWorkId))
      for (const m of matRows) {
        const cleanMat = m.title.split('：')[0].slice(0, 6)
        const hit = newChapterIds.find((nc) =>
          nc.plannedSections.some((sec) => sec.includes(cleanMat) || m.title.includes(sec.slice(0, 6)))
        )
        await db
          .update(materials)
          .set({ chapterId: hit ? hit.id : null })
          .where(eq(materials.id, m.id))
      }
    }
  }

  const full = await hydrateWork(targetWorkId)
  return c.json(full)
})

worksRoutes.put('/:workId/chapters', async (c) => {
  const user = await getOrCreateSessionUser(c)
  const owned = await getOwnedWork(c.req.param('workId'), user.id)
  if (!owned) return c.json({ error: '作品不存在' }, 404)

  const body = (await c.req.json().catch(() => ({}))) as {
    chapters?: Array<{ id?: string; no: string; title: string; intro?: string }>
    outlineConfirmed?: boolean
  }
  const incoming = body.chapters || []
  if (!incoming.length) return c.json({ error: '目录不能为空' }, 400)

  const db = getDb()
  const existing = await db.select().from(chapters).where(eq(chapters.workId, owned.id))
  const existingMap = new Map(existing.map((ch) => [ch.id, ch]))
  const keptIds = new Set<string>()

  for (let i = 0; i < incoming.length; i++) {
    const item = incoming[i]
    if (item.id && existingMap.has(item.id)) {
      keptIds.add(item.id)
      await db
        .update(chapters)
        .set({
          sortOrder: i,
          no: item.no,
          title: item.title,
          intro: item.intro ?? existingMap.get(item.id)!.intro,
          updatedAt: new Date(),
        })
        .where(eq(chapters.id, item.id))
    } else {
      const newId = genId('ch')
      keptIds.add(newId)
      await db.insert(chapters).values({
        id: newId,
        workId: owned.id,
        sortOrder: i,
        no: item.no,
        title: item.title,
        intro: item.intro || '',
        contentHtml: '',
        composeMode: 'assist',
        words: 0,
        illustrationLabel: item.title.slice(0, 6),
        illustrationUrl: './images/ill-canal.jpg',
        illustrationIsAi: false,
        audioStatus: 'pending',
        audioUrl: '',
        audioDuration: '00:00',
      })
    }
  }

  for (const old of existing) {
    if (!keptIds.has(old.id)) {
      await db.delete(chapters).where(eq(chapters.id, old.id))
    }
  }

  if (typeof body.outlineConfirmed === 'boolean') {
    await db
      .update(works)
      .set({ outlineConfirmed: body.outlineConfirmed, updatedAt: new Date() })
      .where(eq(works.id, owned.id))
  }

  const full = await hydrateWork(owned.id)
  return c.json(full)
})

/* ── Step 3: 章节正文保存、AI 改写/初稿、版本管理 ──────────── */

worksRoutes.put('/:workId/chapters/:chapterId', async (c) => {
  const user = await getOrCreateSessionUser(c)
  const owned = await getOwnedWork(c.req.param('workId'), user.id)
  if (!owned) return c.json({ error: '作品不存在' }, 404)

  const db = getDb()
  const [ch] = await db
    .select()
    .from(chapters)
    .where(and(eq(chapters.id, c.req.param('chapterId')), eq(chapters.workId, owned.id)))
    .limit(1)
  if (!ch) return c.json({ error: '章节不存在' }, 404)

  const body = (await c.req.json().catch(() => ({}))) as {
    contentHtml?: string
    composeMode?: 'original' | 'assist' | 'create'
    title?: string
    intro?: string
  }

  const patch: Record<string, unknown> = { updatedAt: new Date() }
  if (typeof body.contentHtml === 'string') {
    patch.contentHtml = body.contentHtml
    patch.words = countWords(body.contentHtml)
  }
  if (body.composeMode) patch.composeMode = body.composeMode
  if (typeof body.title === 'string' && body.title.trim()) patch.title = body.title.trim()
  if (typeof body.intro === 'string') patch.intro = body.intro

  await db.update(chapters).set(patch).where(eq(chapters.id, ch.id))
  await db.update(works).set({ updatedAt: new Date() }).where(eq(works.id, owned.id))
  return c.json({ ok: true, words: (patch.words as number | undefined) ?? ch.words })
})

worksRoutes.post('/:workId/chapters/:chapterId/ai', async (c) => {
  const user = await getOrCreateSessionUser(c)
  const owned = await getOwnedWork(c.req.param('workId'), user.id)
  if (!owned) return c.json({ error: '作品不存在' }, 404)

  const db = getDb()
  const [ch] = await db
    .select()
    .from(chapters)
    .where(and(eq(chapters.id, c.req.param('chapterId')), eq(chapters.workId, owned.id)))
    .limit(1)
  if (!ch) return c.json({ error: '章节不存在' }, 404)

  const body = (await c.req.json().catch(() => ({}))) as {
    action?: string
    selectedText?: string
    surroundingText?: string
    customPrompt?: string
  }

  const matRows = await db.select().from(materials).where(eq(materials.workId, owned.id))
  // 严格只取显式归属本章的素材；仅在用户新建草稿且完全无归属映射时才兜底未归类素材，避免串入旧示范素材
  const assignedToChapter = matRows.filter((m) => !m.recycled && m.chapterId === ch.id)
  const fallbackDraftMats =
    assignedToChapter.length === 0 && owned.draft
      ? matRows.filter((m) => !m.recycled && !m.chapterId)
      : []
  const chapterMats = [...assignedToChapter, ...fallbackDraftMats]
    .slice(0, 3)
    .map((m) => `《${m.title}》\n${m.content}`)
  const plannedSections = parseJsonArray(ch.plannedSectionsJson)

  try {
    const result = await runComposeAi({
      action: body.action || '润色',
      workTitle: owned.title,
      template: owned.template,
      chapterTitle: `${ch.no} ${ch.title}`,
      chapterIntro: ch.intro,
      plannedSections,
      selectedText: body.selectedText,
      surroundingText: body.surroundingText,
      materialExcerpts: chapterMats,
      customPrompt: body.customPrompt,
    })
    return c.json(result)
  } catch (err) {
    return c.json({ error: (err as Error).message || 'AI 处理失败' }, 502)
  }
})

worksRoutes.post('/:workId/chapters/:chapterId/versions', async (c) => {
  const user = await getOrCreateSessionUser(c)
  const owned = await getOwnedWork(c.req.param('workId'), user.id)
  if (!owned) return c.json({ error: '作品不存在' }, 404)

  const chapterId = c.req.param('chapterId')
  const db = getDb()
  const existing = await db
    .select()
    .from(chapterVersions)
    .where(and(eq(chapterVersions.chapterId, chapterId), eq(chapterVersions.workId, owned.id)))

  const maxNo = existing.reduce((m, v) => Math.max(m, Number(v.label.replace('v1.', '')) || 0), 0)
  const body = (await c.req.json().catch(() => ({}))) as { html?: string; note?: string }
  const label = `v1.${maxNo + 1}`
  const id = genId('ver')
  const now = new Date()

  const htmlContent = body.html || ''
  await db.insert(chapterVersions).values({
    id,
    chapterId,
    workId: owned.id,
    label,
    note: body.note || '手动保存当前版本',
    contentHtml: htmlContent,
    createdAt: now,
  })
  // 保存版本快照时同步落库最新正文，避免防抖窗口内刷新丢稿
  await db
    .update(chapters)
    .set({
      contentHtml: htmlContent,
      words: countWords(htmlContent),
      updatedAt: now,
    })
    .where(and(eq(chapters.id, chapterId), eq(chapters.workId, owned.id)))
  await db.update(works).set({ updatedAt: now }).where(eq(works.id, owned.id))

  return c.json({
    version: {
      id,
      label,
      time: now.toLocaleString('zh-CN', { hour12: false }).slice(0, 16),
      note: body.note || '手动保存当前版本',
      html: body.html || '',
    },
  })
})

worksRoutes.post('/:workId/chapters/:chapterId/versions/:versionId/restore', async (c) => {
  const user = await getOrCreateSessionUser(c)
  const owned = await getOwnedWork(c.req.param('workId'), user.id)
  if (!owned) return c.json({ error: '作品不存在' }, 404)

  const chapterId = c.req.param('chapterId')
  const versionId = c.req.param('versionId')
  const db = getDb()
  const [ver] = await db
    .select()
    .from(chapterVersions)
    .where(
      and(
        eq(chapterVersions.id, versionId),
        eq(chapterVersions.chapterId, chapterId),
        eq(chapterVersions.workId, owned.id)
      )
    )
    .limit(1)
  if (!ver) return c.json({ error: '版本不存在' }, 404)

  await db
    .update(chapters)
    .set({
      contentHtml: ver.contentHtml,
      words: countWords(ver.contentHtml),
      updatedAt: new Date(),
    })
    .where(eq(chapters.id, chapterId))

  return c.json({ html: ver.contentHtml, label: ver.label })
})

/* ── Step 4: 异步智能审校任务与进度查询 ───────────────────── */

worksRoutes.post('/:workId/proofread', async (c) => {
  const user = await getOrCreateSessionUser(c)
  const owned = await getOwnedWork(c.req.param('workId'), user.id)
  if (!owned) return c.json({ error: '作品不存在' }, 404)

  const db = getDb()
  const chRows = await db
    .select()
    .from(chapters)
    .where(eq(chapters.workId, owned.id))
    .orderBy(asc(chapters.sortOrder))

  const totalWrittenWords = chRows.reduce((sum, ch) => sum + countWords(ch.contentHtml), 0)
  if (totalWrittenWords < 20) {
    return c.json(
      { error: '当前全书正文内容过少，请先在「章节编纂」撰写或生成正文后再提交审校' },
      400
    )
  }

  const jobId = genId('job')
  await db.insert(proofreadJobs).values({
    id: jobId,
    workId: owned.id,
    status: 'running',
    progress: 5,
    currentChapter: chRows[0] ? `${chRows[0].no} · ${chRows[0].title}` : '',
  })

  // 后台异步逐章审校
  void (async () => {
    try {
      const total = Math.max(1, chRows.length)
      for (let i = 0; i < chRows.length; i++) {
        const ch = chRows[i]
        const label = `${ch.no} · ${ch.title}`
        await db
          .update(proofreadJobs)
          .set({
            progress: Math.min(95, Math.round(((i + 0.3) / total) * 100)),
            currentChapter: label,
          })
          .where(eq(proofreadJobs.id, jobId))

        const plain = ch.contentHtml
          .replace(/<\/(p|h1|h2|h3|blockquote|div|li)>/gi, '\n')
          .replace(/<[^>]+>/g, '')
          .replace(/&nbsp;/g, ' ')
          .trim()

        const { items } = await proofreadChapterText({
          workTitle: owned.title,
          template: owned.template,
          chapterLabel: label,
          plainText: plain,
        })

        for (const item of items) {
          await db.insert(errataItems).values({
            id: genId('err'),
            jobId,
            workId: owned.id,
            chapterId: ch.id,
            chapter: label,
            location: item.location,
            type: item.type,
            quote: item.quote,
            suggestion: item.suggestion,
            status: 'pending',
          })
        }

        await db
          .update(proofreadJobs)
          .set({ progress: Math.min(98, Math.round(((i + 1) / total) * 100)) })
          .where(eq(proofreadJobs.id, jobId))
      }

      await db
        .update(proofreadJobs)
        .set({ status: 'done', progress: 100, currentChapter: '', finishedAt: new Date() })
        .where(eq(proofreadJobs.id, jobId))
    } catch (err) {
      await db
        .update(proofreadJobs)
        .set({
          status: 'error',
          errorMessage: (err as Error).message || '审校任务执行失败',
          finishedAt: new Date(),
        })
        .where(eq(proofreadJobs.id, jobId))
    }
  })()

  return c.json({ jobId, phase: 'running', progress: 5 })
})

worksRoutes.get('/:workId/proofread/status', async (c) => {
  const user = await getOrCreateSessionUser(c)
  const owned = await getOwnedWork(c.req.param('workId'), user.id)
  if (!owned) return c.json({ error: '作品不存在' }, 404)

  const db = getDb()
  const [job] = await db
    .select()
    .from(proofreadJobs)
    .where(eq(proofreadJobs.workId, owned.id))
    .orderBy(desc(proofreadJobs.createdAt))
    .limit(1)

  if (!job) {
    return c.json({ phase: 'idle', progress: 0, currentChapter: '', errata: [] })
  }

  const errRows = await db.select().from(errataItems).where(eq(errataItems.jobId, job.id))
  return c.json({
    jobId: job.id,
    phase: job.status,
    progress: job.progress,
    currentChapter: job.currentChapter,
    errorMessage: job.errorMessage,
    errata: errRows.map((e) => ({
      id: e.id,
      chapter: e.chapter,
      location: e.location,
      type: e.type,
      quote: e.quote,
      suggestion: e.suggestion,
      status: e.status,
    })),
  })
})

/* ── Step 5: AI 封面、章节插画、真实有声 TTS 与打包交付 ────── */

worksRoutes.post('/:workId/covers/generate', async (c) => {
  const user = await getOrCreateSessionUser(c)
  const owned = await getOwnedWork(c.req.param('workId'), user.id)
  if (!owned) return c.json({ error: '作品不存在' }, 404)

  try {
    const db = getDb()
    const chRows = await db
      .select()
      .from(chapters)
      .where(eq(chapters.workId, owned.id))
      .orderBy(asc(chapters.sortOrder))
    const chapterSummaries = chRows.map((ch) => `${ch.no} ${ch.title}: ${ch.intro}`)

    const result = await generateWorkCovers({
      workId: owned.id,
      workTitle: owned.title,
      author: owned.author,
      template: owned.template,
      theme: owned.theme,
      chapterSummaries,
    })

    await db.delete(coverCandidates).where(eq(coverCandidates.workId, owned.id))
    for (const cov of result.covers) {
      await db.insert(coverCandidates).values({
        id: genId('cov'),
        workId: owned.id,
        key: cov.key,
        name: cov.name,
        desc: cov.desc,
        paletteJson: JSON.stringify(cov.palette),
        imageUrl: cov.imageUrl,
        isAi: cov.isAi,
      })
    }

    if (!owned.selectedCoverId && result.covers[0]) {
      await db
        .update(works)
        .set({ selectedCoverId: result.covers[0].key, updatedAt: new Date() })
        .where(eq(works.id, owned.id))
    }

    return c.json({
      covers: result.covers.map((cov) => ({
        id: cov.key,
        name: cov.name,
        desc: cov.desc,
        palette: cov.palette,
        img: cov.imageUrl,
        isAi: cov.isAi,
      })),
      provider: result.provider,
      notice: result.notice,
    })
  } catch (err) {
    return c.json({ error: (err as Error).message || '封面生成失败' }, 502)
  }
})

worksRoutes.post('/:workId/chapters/:chapterId/illustration', async (c) => {
  const user = await getOrCreateSessionUser(c)
  const owned = await getOwnedWork(c.req.param('workId'), user.id)
  if (!owned) return c.json({ error: '作品不存在' }, 404)

  const db = getDb()
  const [ch] = await db
    .select()
    .from(chapters)
    .where(and(eq(chapters.id, c.req.param('chapterId')), eq(chapters.workId, owned.id)))
    .limit(1)
  if (!ch) return c.json({ error: '章节不存在' }, 404)

  try {
    const plainExcerpt = ch.contentHtml
      .replace(/<\/(p|h1|h2|h3|blockquote|div|li)>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ')
      .trim()

    const res = await generateChapterIllustration({
      workId: owned.id,
      workTitle: owned.title,
      template: owned.template,
      chapterNo: ch.no,
      chapterTitle: ch.title,
      intro: ch.intro,
      excerpt: plainExcerpt,
    })
    await db
      .update(chapters)
      .set({
        illustrationUrl: res.imageUrl,
        illustrationIsAi: res.isAi,
        updatedAt: new Date(),
      })
      .where(eq(chapters.id, ch.id))

    return c.json({
      chapterId: ch.id,
      illustrationImg: res.imageUrl,
      illustrationIsAi: res.isAi,
      provider: res.provider,
      notice: res.notice,
    })
  } catch (err) {
    return c.json({ error: (err as Error).message || '章节配图生成失败' }, 502)
  }
})

worksRoutes.post('/:workId/chapters/:chapterId/audio', async (c) => {
  const user = await getOrCreateSessionUser(c)
  const owned = await getOwnedWork(c.req.param('workId'), user.id)
  if (!owned) return c.json({ error: '作品不存在' }, 404)

  const body = (await c.req.json().catch(() => ({}))) as { voicePreset?: string }
  const voicePreset = body.voicePreset || owned.voicePreset || 'warm-male'

  const db = getDb()
  const [ch] = await db
    .select()
    .from(chapters)
    .where(and(eq(chapters.id, c.req.param('chapterId')), eq(chapters.workId, owned.id)))
    .limit(1)
  if (!ch) return c.json({ error: '章节不存在' }, 404)

  const res = await synthesizeChapterAudio({
    workId: owned.id,
    chapterTitle: `${ch.no} ${ch.title}`,
    contentHtml: ch.contentHtml,
    intro: ch.intro,
    voicePreset,
  })

  await db
    .update(chapters)
    .set({
      audioStatus: 'ready',
      audioUrl: res.audioUrl,
      audioDuration: res.duration,
      updatedAt: new Date(),
    })
    .where(eq(chapters.id, ch.id))

  return c.json({
    chapterId: ch.id,
    audio: { status: 'ready', url: res.audioUrl, duration: res.duration },
    provider: res.provider,
    notice: res.notice,
  })
})

worksRoutes.post('/:workId/audio/generate-all', async (c) => {
  const user = await getOrCreateSessionUser(c)
  const owned = await getOwnedWork(c.req.param('workId'), user.id)
  if (!owned) return c.json({ error: '作品不存在' }, 404)

  const body = (await c.req.json().catch(() => ({}))) as { voicePreset?: string }
  const voicePreset = body.voicePreset || owned.voicePreset || 'warm-male'

  const db = getDb()
  const chRows = await db
    .select()
    .from(chapters)
    .where(eq(chapters.workId, owned.id))
    .orderBy(asc(chapters.sortOrder))

  const totalWrittenWords = chRows.reduce((sum, ch) => sum + countWords(ch.contentHtml), 0)
  if (totalWrittenWords < 20) {
    return c.json(
      { error: '当前全书正文内容过少，请先在「章节编纂」撰写或生成正文后再提交审校' },
      400
    )
  }

  const updated: Record<string, { status: 'ready'; url: string; duration: string }> = {}
  let notice: string | undefined

  for (const ch of chRows) {
    const res = await synthesizeChapterAudio({
      workId: owned.id,
      chapterTitle: `${ch.no} ${ch.title}`,
      contentHtml: ch.contentHtml,
      intro: ch.intro,
      voicePreset,
    })
    if (res.notice) notice = res.notice
    await db
      .update(chapters)
      .set({
        audioStatus: 'ready',
        audioUrl: res.audioUrl,
        audioDuration: res.duration,
        updatedAt: new Date(),
      })
      .where(eq(chapters.id, ch.id))
    updated[ch.id] = { status: 'ready', url: res.audioUrl, duration: res.duration }
  }

  return c.json({ audioByChapter: updated, notice })
})

worksRoutes.get('/:workId/deliverables/book-html', async (c) => {
  const user = await getOrCreateSessionUser(c)
  const owned = await getOwnedWork(c.req.param('workId'), user.id)
  if (!owned) return c.json({ error: '作品不存在' }, 404)

  const db = getDb()
  const chRows = await db
    .select()
    .from(chapters)
    .where(eq(chapters.workId, owned.id))
    .orderBy(asc(chapters.sortOrder))

  const totalWrittenWords = chRows.reduce((sum, ch) => sum + countWords(ch.contentHtml), 0)
  if (totalWrittenWords < 20) {
    return c.json(
      { error: '当前全书正文内容过少，请先在「章节编纂」撰写或生成正文后再提交审校' },
      400
    )
  }

  const html = buildBookPrintHtml(owned, chRows)
  const filename = encodeURIComponent(`${owned.title}-图文成书排版稿.html`)
  return new Response(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Disposition': `attachment; filename*=UTF-8''${filename}`,
    },
  })
})

worksRoutes.get('/:workId/deliverables/annotated-html', async (c) => {
  const user = await getOrCreateSessionUser(c)
  const owned = await getOwnedWork(c.req.param('workId'), user.id)
  if (!owned) return c.json({ error: '作品不存在' }, 404)

  const db = getDb()
  const [chRows, jobRows] = await Promise.all([
    db.select().from(chapters).where(eq(chapters.workId, owned.id)).orderBy(asc(chapters.sortOrder)),
    db.select().from(proofreadJobs).where(eq(proofreadJobs.workId, owned.id)).orderBy(desc(proofreadJobs.createdAt)).limit(1),
  ])
  const errRows = jobRows[0]
    ? await db.select().from(errataItems).where(eq(errataItems.jobId, jobRows[0].id))
    : []

  const html = buildServerAnnotatedHtml(owned, chRows, errRows)
  const filename = encodeURIComponent(`${owned.title}-审校批注稿.html`)
  return new Response(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Disposition': `attachment; filename*=UTF-8''${filename}`,
    },
  })
})

worksRoutes.get('/:workId/deliverables/bundle', async (c) => {
  const user = await getOrCreateSessionUser(c)
  const owned = await getOwnedWork(c.req.param('workId'), user.id)
  if (!owned) return c.json({ error: '作品不存在' }, 404)

  const db = getDb()
  const [chRows, coverRows, jobRows] = await Promise.all([
    db.select().from(chapters).where(eq(chapters.workId, owned.id)).orderBy(asc(chapters.sortOrder)),
    db.select().from(coverCandidates).where(eq(coverCandidates.workId, owned.id)),
    db.select().from(proofreadJobs).where(eq(proofreadJobs.workId, owned.id)).orderBy(desc(proofreadJobs.createdAt)).limit(1),
  ])
  const errRows = jobRows[0]
    ? await db.select().from(errataItems).where(eq(errataItems.jobId, jobRows[0].id))
    : []
  const selectedCover = coverRows.find((cov) => cov.key === owned.selectedCoverId) || coverRows[0]

  const zipStream = createDeliverablesZipStream(
    owned,
    chRows,
    errRows,
    selectedCover?.imageUrl || ''
  )
  const webStream = Readable.toWeb(zipStream) as ReadableStream
  const filename = encodeURIComponent(`${owned.title}-成果交付包.zip`)
  return new Response(webStream, {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename*=UTF-8''${filename}`,
    },
  })
})

export default worksRoutes
