import type { StepId } from '@/types'
import { STEP_ORDER } from '@/data/steps'

/* ────────────────────────────────────────────────────────────
   Hash 路由：让「浏览器后退」和「刷新」都能回到原来的位置。
   静态托管只有 index.html 一个入口，所以用 hash 而不用 history 路径，
   否则刷新会 404。
   约定：
     #/                       作品列表
     #/work/<step>            某一步（step 必须是五步之一）
     #/work/compose/<chapter> 编纂页的某一章
     #/reader                 阅读端封面
     #/reader/<chapter>       阅读端某一章
   ──────────────────────────────────────────────────────────── */

export const workPath = (step: StepId, chapter?: string) => `/work/${step}${chapter ? `/${chapter}` : ''}`
export const readerPath = (chapter?: string) => `/reader${chapter ? `/${chapter}` : ''}`

export const isStepId = (v: string): v is StepId => (STEP_ORDER as string[]).includes(v)

export interface WorkRoute {
  step: StepId
  chapter?: string
}

/** 解析 /work/... ；非法 step 回落到素材整理 */
export function parseWork(pathname: string): WorkRoute {
  const [, , step, chapter] = pathname.split('/')
  return {
    step: step && isStepId(step) ? step : 'materials',
    chapter: chapter || undefined,
  }
}

export const parseReaderChapter = (pathname: string): string | undefined => {
  const [, , chapter] = pathname.split('/')
  return chapter || undefined
}
