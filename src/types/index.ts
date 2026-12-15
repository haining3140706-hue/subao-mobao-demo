export type StepId =
  | 'materials'
  | 'outline'
  | 'compose'
  | 'proofread'
  | 'produce'

export type StepStatus = 'done' | 'active' | 'todo'

export interface Material {
  id: string
  title: string
  date: string
  words: number
  source: string
  tags: string[]
  duplicated?: boolean
  chapterId?: string
}

export interface Chapter {
  id: string
  no: string
  title: string
  intro: string
  words: number
  audio?: { duration: string; status: 'ready' | 'pending' }
  illustration?: string
  illustrationImg?: string
}

export interface ErrataItem {
  id: string
  chapter: string
  location: string
  type: '字词标点' | '事实疑点' | '体例格式' | '表述一致性' | '导向风险'
  quote: string
  suggestion: string
  status: 'pending' | 'accepted' | 'ignored'
  /** 处置留痕：谁在什么时候采纳 / 忽略 */
  disposedBy?: string
  disposedAt?: string
}

export type ComposeMode = 'original' | 'assist' | 'create'

export interface WorkInfo {
  title: string
  author: string
  authorRole: string
  template: string
  theme: string
  /** 统计口径统一由 data/mock 从篇目明细汇总，避免全书数字与明细对不上 */
  stats: {
    articles: number
    words: string
    wordsNum: number
    chapters: number
    audioMinutes: number
  }
}
