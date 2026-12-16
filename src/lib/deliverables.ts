import { bookMeta, chapters as seedChapters, work } from '@/data/mock'
import type { Chapter, ErrataItem } from '@/types'

/** 浏览器端落地一个文本文件 */
export function downloadText(filename: string, content: string, type = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  a.click()
  URL.revokeObjectURL(a.href)
}

export interface DeliverableCtx {
  title: string
  errata: ErrataItem[]
  pdfConfirmedAt: string | null
  /** 「N 章 · 已完成 M 章 · 约 X 分钟」 */
  audioMeta: string
  audioReady: boolean
  pdfMeta: string
  scale: string
}

export interface DeliverableRow {
  name: string
  meta: string
  ok: boolean
  state?: string
}

export interface CtxInput {
  title: string
  draft: boolean
  articles: number
  errata: ErrataItem[]
  pdfConfirmedAt: string | null
  audioState: Record<string, 'ready' | 'pending'>
  chaptersList?: Chapter[]
  audioDurations?: Record<string, string>
}

const minutesOf = (duration?: string) => {
  const [m, s] = (duration ?? '00:00').split(':').map(Number)
  return (m || 0) + (s || 0) / 60
}

/** 已就绪章节的音频总时长（分钟）：首页、交付清单共用 */
export const audioMinutesOf = (
  state: Record<string, 'ready' | 'pending'>,
  list: Chapter[] = seedChapters,
  durations?: Record<string, string>
) =>
  Math.round(
    list
      .filter((c) => state[c.id] === 'ready')
      .reduce((sum, c) => sum + minutesOf(durations?.[c.id] ?? c.audio?.duration), 0)
  )

/** 交付口径的唯一来源：成果清单、底部打包按钮、清单文本三处共用 */
export function makeCtx(i: CtxInput): DeliverableCtx {
  const list = i.chaptersList?.length ? i.chaptersList : seedChapters
  const ready = list.filter((c) => i.audioState[c.id] === 'ready')
  const minutes = audioMinutesOf(i.audioState, list, i.audioDurations)
  return {
    title: i.title,
    errata: i.errata,
    pdfConfirmedAt: i.pdfConfirmedAt,
    audioMeta: `${list.length} 章 · 已完成 ${ready.length} 章${ready.length ? ` · 约 ${Math.max(1, minutes)} 分钟` : ''}`,
    audioReady: list.length > 0 && ready.length === list.length,
    pdfMeta: i.draft
      ? `${list.length} 章 · 支持在线排版导出（打印另存 PDF）`
      : `${list.length} 章 · ${bookMeta.pdfPages} 页 · 全彩插图 · ${bookMeta.pdfMB} MB`,
    scale: i.draft
      ? `${i.articles} 篇 · ${list.length} 章`
      : `${i.articles || work.stats.articles} 篇 · ${work.stats.words} · ${list.length} 章`,
  }
}

export function buildDeliverables(ctx: DeliverableCtx): DeliverableRow[] {
  return [
    {
      name: 'PDF 图文作品',
      meta: ctx.pdfMeta,
      ok: !!ctx.pdfConfirmedAt,
      state: ctx.pdfConfirmedAt ? `已确认 · ${ctx.pdfConfirmedAt}` : '待确认版本',
    },
    {
      name: 'H5 移动阅读作品',
      meta: '图文 + 有声 · 二维码入口',
      ok: true,
    },
    {
      name: '章节有声读物',
      meta: ctx.audioMeta,
      ok: ctx.audioReady,
      state: ctx.audioReady ? '全部就绪' : '仍有章节未生成',
    },
    {
      name: '审校批注稿',
      meta: `${ctx.errata.length} 处批注 · 按章节附于正文之后`,
      ok: ctx.errata.length > 0,
      state: ctx.errata.length > 0 ? '可下载（HTML / 另存 PDF）' : '尚未审校',
    },
  ]
}

export function buildManifest(ctx: DeliverableCtx) {
  const rows = buildDeliverables(ctx)
  return `《${ctx.title}》成果交付清单
作者：${work.author} · ${work.authorRole}
规模：${ctx.scale}
导出时间：${new Date().toLocaleString('zh-CN')}

一、交付物
${rows.map((r, i) => `  ${i + 1}. ${r.name} —— ${r.meta}${r.state ? `（${r.state}）` : ''}`).join('\n')}

二、说明
  素材权属：全部稿件已取得作者授权；AI 生成插画与生成内容均已显式标识。
`
}
