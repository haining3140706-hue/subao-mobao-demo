import { asc, eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { getDb } from '../db/index.js'
import { chapters, coverCandidates, works } from '../db/schema.js'

const publicRoutes = new Hono()

publicRoutes.get('/reader/:shareCode', async (c) => {
  const shareCode = c.req.param('shareCode').trim()
  const pin = (c.req.query('pin') || '').trim()

  const db = getDb()
  const [work] = await db.select().from(works).where(eq(works.shareCode, shareCode)).limit(1)
  if (!work) {
    return c.json({ error: '分享作品不存在或已关闭' }, 404)
  }

  if (work.sharePin && work.sharePin !== pin) {
    return c.json(
      {
        error: pin ? '访问密码不正确' : '此作品已开启受控访问，请输入访问密码',
        requiresPin: true,
        workTitle: work.title,
      },
      403
    )
  }

  const [chRows, coverRows] = await Promise.all([
    db.select().from(chapters).where(eq(chapters.workId, work.id)).orderBy(asc(chapters.sortOrder)),
    db.select().from(coverCandidates).where(eq(coverCandidates.workId, work.id)),
  ])
  const selectedCover = coverRows.find((cov) => cov.key === work.selectedCoverId) || coverRows[0]

  return c.json({
    work: {
      id: work.id,
      title: work.title,
      author: work.author,
      authorRole: work.authorRole,
      template: work.template,
      theme: work.theme,
      shareCode: work.shareCode,
      coverUrl: selectedCover?.imageUrl || './images/cover-red.jpg',
    },
    chapters: chRows.map((ch) => ({
      id: ch.id,
      no: ch.no,
      title: ch.title,
      intro: ch.intro,
      contentHtml: ch.contentHtml,
      words: ch.words,
      illustration: ch.illustrationLabel,
      illustrationImg: ch.illustrationUrl,
      audio: {
        status: ch.audioStatus === 'ready' ? 'ready' : 'pending',
        url: ch.audioUrl || '',
        duration: ch.audioDuration || '00:00',
      },
    })),
  })
})

export default publicRoutes
