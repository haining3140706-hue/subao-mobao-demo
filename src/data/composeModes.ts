import type { ComposeMode } from '@/types'

/** 三种编纂方式的统一文案：目录策划里按章设定，章节编纂页按此提供对应能力 */
export const composeModeMeta: Record<ComposeMode, { name: string; desc: string }> = {
  original: { name: '原稿整理', desc: '体例统一 · 格式调整，不改动事实内容' },
  assist: { name: '辅助编纂', desc: 'AI 润色 · 精简 · 章节衔接，作者逐项确认' },
  create: { name: '辅助创作', desc: 'AI 起草正文 / 前言 / 导读，显式标识后入稿' },
}
