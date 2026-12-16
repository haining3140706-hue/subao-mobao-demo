import type { StepId } from '@/types'
import { STEP_ORDER } from '@/data/steps'

/* ────────────────────────────────────────────────────────────
   Hash 路由：
     #/                          作品列表
     #/work/<step>               某一步（step 必须是五步之一）
     #/work/compose/<chapter>    编纂页的某一章
     #/reader                    工作台 H5 阅读端预览封面
     #/reader/<chapter>          工作台 H5 阅读端某一章
     #/share/<shareCode>         对外公开/受控 H5 分享阅读端
     #/share/<shareCode>/<chId>  对外 H5 分享阅读端指定章
   ──────────────────────────────────────────────────────────── */

export const workPath = (step: StepId, chapter?: string) => `/work/${step}${chapter ? `/${chapter}` : ''}`
export const readerPath = (chapter?: string) => `/reader${chapter ? `/${chapter}` : ''}`
export const sharePath = (shareCode: string, chapter?: string) =>
  `/share/${shareCode}${chapter ? `/${chapter}` : ''}`

export const isStepId = (v: string): v is StepId => (STEP_ORDER as string[]).includes(v)

export interface WorkRoute {
  step: StepId
  chapter?: string
}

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

export const parseShareRoute = (pathname: string): { shareCode?: string; chapter?: string } => {
  const [, , shareCode, chapter] = pathname.split('/')
  return { shareCode: shareCode || undefined, chapter: chapter || undefined }
}
