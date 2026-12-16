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
  customTags?: string[]
  content?: string
  filename?: string
  recycled?: boolean
  duplicated?: boolean
  chapterId?: string
  authorized?: boolean
}

export interface Chapter {
  id: string
  sortOrder?: number
  no: string
  title: string
  intro: string
  words: number
  contentHtml?: string
  composeMode?: ComposeMode
  audio?: { duration: string; status: 'ready' | 'pending'; url?: string }
  illustration?: string
  illustrationImg?: string
  illustrationIsAi?: boolean
  plannedSections?: string[]
}

export interface CoverCandidate {
  id: string
  name: string
  img: string
  palette: string[]
  desc: string
  isAi?: boolean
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

export interface WorkSummary {
  id: string
  title: string
  author: string
  authorRole: string
  template: string
  theme: string
  draft: boolean
  shareCode: string
  coverUrl: string
  stats: {
    articles: number
    wordsNum: number
    chapters: number
    audioReady: number
  }
  updatedAt: string
}

export interface SessionUser {
  id: string
  email: string | null
  displayName: string
  isGuest: boolean
}

export interface ServerCapabilities {
  database: 'postgresql' | 'pglite'
  llm: boolean
  llmModel: string
  image: boolean
  imageProvider: string
  tts: boolean
  ttsProvider: string
}
