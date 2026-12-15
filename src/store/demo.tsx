/* eslint-disable react-refresh/only-export-components -- store 模块同时导出 Provider 与 useDemo hook */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { chapters, errataSeed, materials as materialSeed } from '@/data/mock'
import { chapterContentSeed } from '@/data/chapterContent'
import { STEP_ORDER, stepName } from '@/data/steps'
import type { ComposeMode, ErrataItem, StepId } from '@/types'

/* ────────────────────────────────────────────────────────────
   DemoStore：统一托管跨步骤、跨页面状态，以及全局浮动轻提示与定时器生命周期。
   ──────────────────────────────────────────────────────────── */

export type ProofPhase = 'idle' | 'running' | 'done'
export type UploadStatus = 'extracting' | 'done'

export interface UploadItem {
  id: string
  name: string
  status: UploadStatus
}

export interface VersionEntry {
  id: string
  label: string
  time: string
  note: string
  html: string
}

export interface ToastMessage {
  id: number
  text: string
  tone: 'success' | 'info'
}

/** 正文字数：去掉标签与空白，不依赖 DOM */
export const countWords = (html: string) =>
  html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/\s/g, '').length

const pad = (n: number) => String(n).padStart(2, '0')
const nowText = () => {
  const d = new Date()
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}
const hmText = () => {
  const d = new Date()
  return `今天 ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const blankErrata = (): ErrataItem[] => errataSeed.map((e) => ({ ...e, status: 'pending' }))

const allPendingAudio = (): Record<string, 'ready' | 'pending'> =>
  Object.fromEntries(chapters.map((c) => [c.id, 'pending']))

/** 为预置版本构造可感知差异的历史快照，确保点「恢复」时编辑区可见真实回滚 */
const stripAfterFirstSection = (html: string) => {
  const parts = html.split(/(?=<h3[\s>])/i)
  return parts.length > 2 ? parts.slice(0, 2).join('') : html
}

const stripIntroBlock = (html: string) =>
  html.replace(/<blockquote[^>]*>[\s\S]*?<\/blockquote>/i, '')

const seedVersions = (): Record<string, VersionEntry[]> =>
  Object.fromEntries(
    chapters.map((c) => {
      const full = chapterContentSeed[c.id] ?? ''
      return [
        c.id,
        [
          { id: `${c.id}-v13`, label: 'v1.3', time: '今天 10:24', note: '本章润色定稿 · AI 建议已逐条确认', html: full },
          { id: `${c.id}-v12`, label: 'v1.2', time: '2026-11-25 18:20', note: '整合首篇素材，补齐章节导读', html: stripAfterFirstSection(full) },
          { id: `${c.id}-v11`, label: 'v1.1', time: '2026-11-22 09:40', note: '目录确认后的首个编纂初稿（未加导读）', html: stripIntroBlock(stripAfterFirstSection(full)) },
        ],
      ]
    })
  )

interface DemoStore {
  /* 作品 */
  workTitle: string
  workTemplate: string
  draft: boolean
  materialPool: typeof materialSeed
  createWork: (name: string, template: string) => void

  /* 全局轻提示（不引起页面布局抖动） */
  toast: ToastMessage | null
  showToast: (text: string, tone?: 'success' | 'info') => void
  dismissToast: () => void

  /* 流程 */
  completion: Record<StepId, boolean>
  goNextHint: (from: StepId) => string

  /* 步骤内部状态 */
  chapterModes: Record<string, ComposeMode>
  setChapterMode: (chapterId: string, mode: ComposeMode) => void
  composeChapter: string
  setComposeChapter: (id: string) => void
  outlineStep: 1 | 2
  setOutlineStep: (s: 1 | 2) => void
  outlineConfirmed: boolean
  confirmOutline: () => void

  /* 素材 */
  recycled: string[]
  recycle: (id: string) => void
  restore: (id: string) => void
  uploads: UploadItem[]
  addUploads: (names: string[]) => void
  customTags: Record<string, string[]>
  addCustomTag: (materialId: string, tag: string) => void

  /* 编纂 */
  content: Record<string, string>
  setContent: (chapterId: string, html: string) => void
  versions: Record<string, VersionEntry[]>
  saveVersion: (chapterId: string, html: string, note?: string) => VersionEntry
  restoreVersion: (chapterId: string, versionId: string) => string | null

  /* 审校 */
  errata: ErrataItem[]
  proofPhase: ProofPhase
  proofProgress: number
  startProofread: () => void

  /* 制作 */
  cover: string
  setCover: (id: string) => void
  audioState: Record<string, 'ready' | 'pending'>
  regenAudio: (chapterId: string) => void
  readyAllAudio: () => void
  pdfConfirmedAt: string | null
  confirmPdf: () => void
}

const DemoContext = createContext<DemoStore | null>(null)

export function DemoProvider({ children }: { children: ReactNode }) {
  const [workTitle, setWorkTitle] = useState('街巷深处的苏州')
  const [workTemplate, setWorkTemplate] = useState('新闻作品集')
  const [draft, setDraft] = useState(false)

  const [toast, setToast] = useState<ToastMessage | null>(null)
  const toastSeq = useRef(0)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const [chapterModes, setChapterModes] = useState<Record<string, ComposeMode>>(
    Object.fromEntries(chapters.map((c) => [c.id, 'assist' as ComposeMode]))
  )
  const [composeChapter, setComposeChapter] = useState('c1')
  const [outlineStep, setOutlineStep] = useState<1 | 2>(1)
  const [outlineConfirmed, setOutlineConfirmed] = useState(false)

  const [recycled, setRecycled] = useState<string[]>(['m10'])
  const [uploads, setUploads] = useState<UploadItem[]>([])
  const [customTags, setCustomTags] = useState<Record<string, string[]>>({})

  const [content, setContentState] = useState<Record<string, string>>(() => ({ ...chapterContentSeed }))
  const [versions, setVersions] = useState<Record<string, VersionEntry[]>>(seedVersions)

  const [errata, setErrata] = useState<ErrataItem[]>([])
  const [proofPhase, setProofPhase] = useState<ProofPhase>('idle')
  const [proofProgress, setProofProgress] = useState(0)

  const [cover, setCover] = useState('v2')
  const [audioState, setAudioState] = useState<Record<string, 'ready' | 'pending'>>(allPendingAudio)
  const [pdfConfirmedAt, setPdfConfirmedAt] = useState<string | null>(null)

  const uploadSeq = useRef(0)
  const proofTimer = useRef<ReturnType<typeof setInterval> | null>(null)
  const asyncTimers = useRef<Set<ReturnType<typeof setTimeout>>>(new Set())

  const scheduleTimeout = useCallback((fn: () => void, ms: number) => {
    const id = setTimeout(() => {
      asyncTimers.current.delete(id)
      fn()
    }, ms)
    asyncTimers.current.add(id)
    return id
  }, [])

  const clearAllWorkTimers = useCallback(() => {
    if (proofTimer.current) {
      clearInterval(proofTimer.current)
      proofTimer.current = null
    }
    asyncTimers.current.forEach((id) => clearTimeout(id))
    asyncTimers.current.clear()
  }, [])

  useEffect(() => {
    return () => {
      clearAllWorkTimers()
      if (toastTimer.current) clearTimeout(toastTimer.current)
    }
  }, [clearAllWorkTimers])

  /* ── 轻提示 ───────────────────────────────────────────── */

  const dismissToast = useCallback(() => {
    if (toastTimer.current) {
      clearTimeout(toastTimer.current)
      toastTimer.current = null
    }
    setToast(null)
  }, [])

  const showToast = useCallback((text: string, tone: 'success' | 'info' = 'success') => {
    if (toastTimer.current) clearTimeout(toastTimer.current)
    const id = ++toastSeq.current
    setToast({ id, text, tone })
    toastTimer.current = setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr))
      toastTimer.current = null
    }, 3000)
  }, [])

  /* ── 业务动作 ─────────────────────────────────────────── */

  const createWork = useCallback((name: string, template: string) => {
    clearAllWorkTimers()
    setWorkTitle(name)
    setWorkTemplate(template)
    setDraft(true)
    // 流程
    setOutlineStep(1)
    setOutlineConfirmed(false)
    setComposeChapter('c1')
    setChapterModes(Object.fromEntries(chapters.map((c) => [c.id, 'assist' as ComposeMode])))
    // 素材
    setRecycled([])
    setUploads([])
    setCustomTags({})
    // 编纂
    setContentState({})
    setVersions({})
    // 审校
    setErrata([])
    setProofPhase('idle')
    setProofProgress(0)
    // 制作
    setCover('')
    setAudioState(allPendingAudio())
    setPdfConfirmedAt(null)
  }, [clearAllWorkTimers])

  const startProofread = useCallback(() => {
    if (proofTimer.current) clearInterval(proofTimer.current)
    setErrata([])
    setProofPhase('running')
    setProofProgress(0)
    let progress = 0
    proofTimer.current = setInterval(() => {
      progress = Math.min(100, progress + 4)
      setProofProgress(progress)
      if (progress >= 100) {
        if (proofTimer.current) clearInterval(proofTimer.current)
        proofTimer.current = null
        setErrata(blankErrata())
        setProofPhase('done')
      }
    }, 160)
  }, [])

  const addUploads = useCallback((names: string[]) => {
    if (!names.length) return
    const added = names.map((name) => ({ id: `u${++uploadSeq.current}`, name, status: 'extracting' as UploadStatus }))
    setUploads((prev) => [...prev, ...added])
    const ids = new Set(added.map((a) => a.id))
    scheduleTimeout(() => {
      setUploads((prev) => prev.map((u) => (ids.has(u.id) ? { ...u, status: 'done' } : u)))
    }, 1800)
  }, [scheduleTimeout])

  const addCustomTag = useCallback((materialId: string, rawTag: string) => {
    const tag = rawTag.trim()
    if (!tag) return
    setCustomTags((prev) => {
      const existing = prev[materialId] ?? []
      if (existing.includes(tag)) return prev
      return { ...prev, [materialId]: [...existing, tag] }
    })
  }, [])

  const saveVersion = useCallback((chapterId: string, html: string, note = '手动保存当前版本') => {
    const list = versions[chapterId] ?? []
    const maxNo = list.reduce((m, v) => Math.max(m, Number(v.label.replace('v1.', '')) || 0), 0)
    const entry: VersionEntry = {
      id: `${chapterId}-v${Date.now()}`,
      label: `v1.${maxNo + 1}`,
      time: hmText(),
      note,
      html,
    }
    setVersions((prev) => {
      const curr = prev[chapterId] ?? []
      const currMax = curr.reduce((m, v) => Math.max(m, Number(v.label.replace('v1.', '')) || 0), 0)
      const next = { ...entry, label: `v1.${currMax + 1}` }
      return { ...prev, [chapterId]: [next, ...curr] }
    })
    return entry
  }, [versions])

  const restoreVersion = useCallback((chapterId: string, versionId: string) => {
    const target = (versions[chapterId] ?? []).find((v) => v.id === versionId)
    if (!target) return null
    setContentState((prev) => ({ ...prev, [chapterId]: target.html }))
    return target.html
  }, [versions])

  const regenAudio = useCallback((chapterId: string) => {
    setAudioState((prev) => ({ ...prev, [chapterId]: 'pending' }))
    scheduleTimeout(() => {
      setAudioState((prev) => ({ ...prev, [chapterId]: 'ready' }))
    }, 1800)
  }, [scheduleTimeout])

  const readyAllAudio = useCallback(() => {
    setAudioState(allPendingAudio())
    scheduleTimeout(() => {
      setAudioState(Object.fromEntries(chapters.map((c) => [c.id, 'ready' as const])))
    }, 1800)
  }, [scheduleTimeout])

  /* ── 派生：完成条件（唯一口径 + 顺序闸门） ───────────────── */

  const completion = useMemo<Record<StepId, boolean>>(() => {
    const activeMaterials =
      materialSeed.filter((m) => !draft && !recycled.includes(m.id)).length +
      uploads.filter((u) => u.status === 'done').length
    const allChaptersWritten = chapters.every((c) => countWords(content[c.id] ?? '') > 40)
    const errataDone = proofPhase === 'done'
    const audioReady = chapters.every((c) => audioState[c.id] === 'ready')
    const own: Record<StepId, boolean> = {
      materials: activeMaterials > 0,
      outline: outlineConfirmed,
      compose: allChaptersWritten,
      proofread: errataDone,
      produce: !!cover && audioReady,
    }
    const gated = {} as Record<StepId, boolean>
    let blocked = false
    for (const id of STEP_ORDER) {
      blocked = blocked || !own[id]
      gated[id] = !blocked
    }
    return gated
  }, [draft, recycled, uploads, content, proofPhase, audioState, cover, outlineConfirmed])

  const goNextHint = useCallback((from: StepId) => {
    const idx = STEP_ORDER.indexOf(from)
    const next = STEP_ORDER[idx + 1]
    return next ? stepName(next) : ''
  }, [])

  const value = useMemo<DemoStore>(
    () => ({
      workTitle, workTemplate, draft, materialPool: draft ? [] : materialSeed, createWork,
      toast, showToast, dismissToast,
      completion, goNextHint,

      chapterModes,
      setChapterMode: (chapterId, mode) => setChapterModes((prev) => ({ ...prev, [chapterId]: mode })),
      composeChapter, setComposeChapter,
      outlineStep, setOutlineStep,
      outlineConfirmed, confirmOutline: () => setOutlineConfirmed(true),

      recycled,
      recycle: (id) => setRecycled((prev) => (prev.includes(id) ? prev : [...prev, id])),
      restore: (id) => setRecycled((prev) => prev.filter((x) => x !== id)),
      uploads, addUploads,
      customTags, addCustomTag,

      content,
      setContent: (chapterId, html) => setContentState((prev) => ({ ...prev, [chapterId]: html })),
      versions, saveVersion, restoreVersion,

      errata,
      proofPhase, proofProgress, startProofread,

      cover, setCover,
      audioState, regenAudio, readyAllAudio,
      pdfConfirmedAt,
      confirmPdf: () => setPdfConfirmedAt(nowText()),
    }),
    [
      workTitle, workTemplate, draft, createWork,
      toast, showToast, dismissToast,
      completion, goNextHint,
      chapterModes, composeChapter, outlineStep, outlineConfirmed,
      recycled, uploads, addUploads, customTags, addCustomTag,
      content, versions, saveVersion, restoreVersion,
      errata, proofPhase, proofProgress, startProofread,
      cover, audioState, regenAudio, readyAllAudio, pdfConfirmedAt,
    ]
  )

  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>
}

export function useDemo() {
  const ctx = useContext(DemoContext)
  if (!ctx) throw new Error('useDemo 必须在 DemoProvider 内使用')
  return ctx
}
