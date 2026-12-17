/* eslint-disable react-refresh/only-export-components -- store 模块同时导出 Provider 与 useDemo hook */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  chapters as chaptersSeed,
  coverCandidates as coverCandidatesSeed,
  errataSeed,
  materials as materialSeed,
  work as workSeed,
} from '@/data/mock'
import { chapterContentSeed } from '@/data/chapterContent'
import { STEP_ORDER, stepName } from '@/data/steps'
import { api, apiUrl, type HydratedWorkPayload } from '@/lib/api'
import type {
  Chapter,
  ComposeMode,
  CoverCandidate,
  ErrataItem,
  Material,
  ServerCapabilities,
  SessionUser,
  StepId,
  WorkSummary,
} from '@/types'

/* ────────────────────────────────────────────────────────────
   DemoStore：统一托管跨步骤、跨页面状态。
   - 检测到 Node.js 后端 (/api/health) 时自动切换为真实全栈持久化模式；
   - 无后端（如纯静态 GitHub Pages）时优雅保留完整前端演示能力。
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

const allPendingAudio = (list: Chapter[]): Record<string, 'ready' | 'pending'> =>
  Object.fromEntries(list.map((c) => [c.id, 'pending']))

const stripAfterFirstSection = (html: string) => {
  const parts = html.split(/(?=<h3[\s>])/i)
  return parts.length > 2 ? parts.slice(0, 2).join('') : html
}

const stripIntroBlock = (html: string) =>
  html.replace(/<blockquote[^>]*>[\s\S]*?<\/blockquote>/i, '')

const seedVersions = (): Record<string, VersionEntry[]> =>
  Object.fromEntries(
    chaptersSeed.map((c) => {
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
  /* 全栈连接与账号 */
  backendConnected: boolean
  loadingWork: boolean
  user: SessionUser | null
  capabilities: ServerCapabilities | null
  worksList: WorkSummary[]
  activeWorkId: string | null
  shareCode: string
  hasSharePin: boolean
  selectWork: (workId: string) => Promise<void>
  deleteWork: (workId: string) => Promise<void>
  refreshWorks: () => Promise<void>
  login: (email: string, password: string) => Promise<void>
  register: (email: string, password: string, displayName?: string) => Promise<void>
  logout: () => Promise<void>

  /* 当前作品元数据 */
  workTitle: string
  workAuthor: string
  workAuthorRole: string
  workTemplate: string
  workTheme: string
  draft: boolean
  materialPool: Material[]
  chaptersList: Chapter[]
  coversList: CoverCandidate[]
  createWork: (name: string, template: string) => Promise<boolean>

  /* 全局轻提示 */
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
  outlineSummary: string
  outlineSuggestions: string[]
  applyOutline: (payload: {
    outlineText: string
    mode: string
    composeMode: ComposeMode
    direction: string
    prompt?: string
    saveAsNewWork?: boolean
  }) => Promise<void>
  saveChapters: (nextChapters: Array<{ id?: string; no: string; title: string; intro?: string }>, confirm?: boolean) => Promise<void>

  /* 素材 */
  recycled: string[]
  recycle: (id: string) => void
  restore: (id: string) => void
  deleteMaterial: (id: string) => Promise<void>
  uploads: UploadItem[]
  addUploads: (names: string[]) => void
  uploadFiles: (files: File[]) => Promise<void>
  customTags: Record<string, string[]>
  addCustomTag: (materialId: string, tag: string) => void

  /* 编纂 */
  content: Record<string, string>
  setContent: (chapterId: string, html: string) => void
  versions: Record<string, VersionEntry[]>
  saveVersion: (chapterId: string, html: string, note?: string) => VersionEntry
  restoreVersion: (chapterId: string, versionId: string) => string | null
  runAiCompose: (
    chapterId: string,
    payload: { action: string; selectedText?: string; surroundingText?: string; customPrompt?: string },
    signal?: AbortSignal
  ) => Promise<{ text: string; html?: string; provider: string; notice?: string } | null>

  /* 审校 */
  errata: ErrataItem[]
  proofPhase: ProofPhase
  proofProgress: number
  proofCurrentChapter: string
  startProofread: () => void

  /* 制作 */
  cover: string
  setCover: (id: string) => void
  generatingCovers: boolean
  regenerateCovers: () => Promise<void>
  regenIllustration: (chapterId: string) => Promise<void>
  regenAllIllustrations: () => Promise<void>
  voicePreset: string
  setVoicePreset: (voice: string) => void
  audioState: Record<string, 'ready' | 'pending'>
  audioUrls: Record<string, string>
  audioDurations: Record<string, string>
  regenAudio: (chapterId: string) => Promise<void>
  readyAllAudio: () => Promise<void>
  pdfConfirmedAt: string | null
  confirmPdf: () => void
  updateSharePin: (pin: string | null) => Promise<void>
  bundleDownloadUrl: string | null
  bookHtmlDownloadUrl: string | null
  annotatedHtmlDownloadUrl: string | null
}

const DemoContext = createContext<DemoStore | null>(null)

export function DemoProvider({ children }: { children: ReactNode }) {
  const [backendConnected, setBackendConnected] = useState(false)
  const [loadingWork, setLoadingWork] = useState(false)
  const [user, setUser] = useState<SessionUser | null>(null)
  const [capabilities, setCapabilities] = useState<ServerCapabilities | null>(null)
  const [worksList, setWorksList] = useState<WorkSummary[]>([])
  const [activeWorkId, setActiveWorkId] = useState<string | null>(null)
  const [shareCode, setShareCode] = useState('demo-suzhou')
  const [hasSharePin, setHasSharePin] = useState(false)

  const [workTitle, setWorkTitle] = useState(workSeed.title)
  const [workAuthor, setWorkAuthor] = useState(workSeed.author)
  const [workAuthorRole, setWorkAuthorRole] = useState(workSeed.authorRole)
  const [workTemplate, setWorkTemplate] = useState(workSeed.template)
  const [workTheme, setWorkTheme] = useState(workSeed.theme)
  const [draft, setDraft] = useState(false)

  const [materialsState, setMaterialsState] = useState<Material[]>(materialSeed)
  const [chaptersList, setChaptersList] = useState<Chapter[]>(chaptersSeed)
  const [coversList, setCoversList] = useState<CoverCandidate[]>(coverCandidatesSeed)

  const [toast, setToast] = useState<ToastMessage | null>(null)
  const toastSeq = useRef(0)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const [chapterModes, setChapterModes] = useState<Record<string, ComposeMode>>(
    Object.fromEntries(chaptersSeed.map((c) => [c.id, 'assist' as ComposeMode]))
  )
  const [composeChapter, setComposeChapter] = useState('c1')
  const [outlineStep, setOutlineStepState] = useState<1 | 2>(1)
  const [outlineConfirmed, setOutlineConfirmed] = useState(false)
  const [outlineSummary, setOutlineSummary] = useState('')
  const [outlineSuggestions, setOutlineSuggestions] = useState<string[]>([])

  const [recycled, setRecycled] = useState<string[]>(['m10'])
  const [uploads, setUploads] = useState<UploadItem[]>([])
  const [customTags, setCustomTags] = useState<Record<string, string[]>>({})

  const [content, setContentState] = useState<Record<string, string>>(() => ({ ...chapterContentSeed }))
  const [versions, setVersions] = useState<Record<string, VersionEntry[]>>(seedVersions)

  const [errata, setErrata] = useState<ErrataItem[]>([])
  const [proofPhase, setProofPhase] = useState<ProofPhase>('idle')
  const [proofProgress, setProofProgress] = useState(0)
  const [proofCurrentChapter, setProofCurrentChapter] = useState('')

  const [cover, setCoverState] = useState('v2')
  const [generatingCovers, setGeneratingCovers] = useState(false)
  const [voicePreset, setVoicePresetState] = useState('warm-male')
  const [audioState, setAudioState] = useState<Record<string, 'ready' | 'pending'>>(() =>
    allPendingAudio(chaptersSeed)
  )
  const [audioUrls, setAudioUrls] = useState<Record<string, string>>({})
  const [audioDurations, setAudioDurations] = useState<Record<string, string>>(
    Object.fromEntries(chaptersSeed.map((c) => [c.id, c.audio?.duration ?? '00:00']))
  )
  const [pdfConfirmedAt, setPdfConfirmedAt] = useState<string | null>(null)

  const uploadSeq = useRef(0)
  const proofTimer = useRef<ReturnType<typeof setInterval> | null>(null)
  const asyncTimers = useRef<Set<ReturnType<typeof setTimeout>>>(new Set())
  const saveContentTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map())
  const pendingContentSaves = useRef<Map<string, { workId: string; chapterId: string; html: string }>>(new Map())
  const activeWorkIdRef = useRef<string | null>(null)
  const backendConnectedRef = useRef(false)

  useEffect(() => {
    activeWorkIdRef.current = activeWorkId
  }, [activeWorkId])

  useEffect(() => {
    backendConnectedRef.current = backendConnected
  }, [backendConnected])

  const scheduleTimeout = useCallback((fn: () => void, ms: number) => {
    const id = setTimeout(() => {
      asyncTimers.current.delete(id)
      fn()
    }, ms)
    asyncTimers.current.add(id)
    return id
  }, [])

  const flushPendingSaves = useCallback(() => {
    saveContentTimers.current.forEach((id) => clearTimeout(id))
    saveContentTimers.current.clear()
    const entries = Array.from(pendingContentSaves.current.values())
    pendingContentSaves.current.clear()
    if (!backendConnectedRef.current || !entries.length) return
    for (const item of entries) {
      void api.saveChapterContent(item.workId, item.chapterId, { contentHtml: item.html }).catch(() => {})
    }
  }, [])

  const clearAllWorkTimers = useCallback(() => {
    if (proofTimer.current) {
      clearInterval(proofTimer.current)
      proofTimer.current = null
    }
    asyncTimers.current.forEach((id) => clearTimeout(id))
    asyncTimers.current.clear()
    flushPendingSaves()
  }, [flushPendingSaves])

  useEffect(() => {
    const onUnload = () => flushPendingSaves()
    window.addEventListener('pagehide', onUnload)
    return () => {
      window.removeEventListener('pagehide', onUnload)
      clearAllWorkTimers()
      if (toastTimer.current) clearTimeout(toastTimer.current)
    }
  }, [clearAllWorkTimers, flushPendingSaves])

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
    }, 3400)
  }, [])

  /* ── 后端聚合态回填 ───────────────────────────────────── */

  const startProofreadPoll = useCallback((workId: string) => {
    if (proofTimer.current) clearInterval(proofTimer.current)
    proofTimer.current = setInterval(async () => {
      if (activeWorkIdRef.current !== workId) {
        if (proofTimer.current) clearInterval(proofTimer.current)
        proofTimer.current = null
        return
      }
      try {
        const st = await api.getProofreadStatus(workId)
        setProofProgress(st.progress)
        setProofCurrentChapter(st.currentChapter || '')
        if (st.phase === 'done') {
          if (proofTimer.current) clearInterval(proofTimer.current)
          proofTimer.current = null
          setErrata(st.errata)
          setProofPhase('done')
          showToast(`智能审校完成，共发现 ${st.errata.length} 处批注建议`)
        } else if (st.phase === 'error') {
          if (proofTimer.current) clearInterval(proofTimer.current)
          proofTimer.current = null
          setProofPhase('idle')
          showToast(st.errorMessage || '智能审校遇到错误，请重试', 'info')
        }
      } catch {
        // 静默重试下一次轮询
      }
    }, 1100)
  }, [showToast])

  const applyHydratedWork = useCallback(
    (payload: HydratedWorkPayload) => {
      clearAllWorkTimers()
      const w = payload.work
      setActiveWorkId(w.id)
      activeWorkIdRef.current = w.id
      try {
        localStorage.setItem('subao_active_work_id', w.id)
      } catch {
        // ignore
      }

      setWorkTitle(w.title)
      setWorkAuthor(w.author)
      setWorkAuthorRole(w.authorRole)
      setWorkTemplate(w.template)
      setWorkTheme(w.theme)
      setDraft(w.draft)
      setShareCode(w.shareCode)
      setHasSharePin(w.hasSharePin)
      setOutlineStepState(w.outlineStep)
      setOutlineConfirmed(w.outlineConfirmed)
      setOutlineSummary(w.outlineSummary || '')
      setOutlineSuggestions(w.outlineSuggestions || [])
      setCoverState(w.selectedCoverId)
      setVoicePresetState(w.voicePreset || 'warm-male')
      setPdfConfirmedAt(w.pdfConfirmedAt)

      setMaterialsState(payload.materials)
      setRecycled(payload.materials.filter((m) => m.recycled).map((m) => m.id))
      setUploads([])
      const ct: Record<string, string[]> = {}
      for (const m of payload.materials) {
        if (m.customTags?.length) ct[m.id] = m.customTags
      }
      setCustomTags(ct)

      setChaptersList(payload.chapters)
      setComposeChapter(payload.chapters[0]?.id ?? 'c1')
      setChapterModes(
        Object.fromEntries(payload.chapters.map((c) => [c.id, c.composeMode ?? 'assist']))
      )
      setContentState(
        Object.fromEntries(payload.chapters.map((c) => [c.id, c.contentHtml ?? '']))
      )
      setVersions(payload.versionsByChapter)

      setAudioState(
        Object.fromEntries(payload.chapters.map((c) => [c.id, c.audio?.status ?? 'pending']))
      )
      setAudioUrls(
        Object.fromEntries(payload.chapters.map((c) => [c.id, c.audio?.url ?? '']))
      )
      setAudioDurations(
        Object.fromEntries(payload.chapters.map((c) => [c.id, c.audio?.duration ?? '00:00']))
      )

      setCoversList(payload.covers.length ? payload.covers : coverCandidatesSeed)

      const pr = payload.proofread
      setErrata(payload.errata)
      setProofPhase(pr.phase === 'running' || pr.phase === 'done' ? pr.phase : 'idle')
      setProofProgress(pr.progress)
      setProofCurrentChapter(pr.currentChapter || '')
      if (pr.phase === 'running') {
        startProofreadPoll(w.id)
      }
    },
    [clearAllWorkTimers, startProofreadPoll]
  )

  const refreshWorks = useCallback(async () => {
    if (!backendConnectedRef.current) return
    const { works } = await api.listWorks()
    setWorksList(works)
  }, [])

  const bootstrapOnline = useCallback(async () => {
    setLoadingWork(true)
    try {
      const me = await api.getMe()
      setUser(me.user)
      setCapabilities(me.capabilities)

      const { works } = await api.listWorks()
      setWorksList(works)

      const savedId = (() => {
        try {
          return localStorage.getItem('subao_active_work_id')
        } catch {
          return null
        }
      })()
      const targetId =
        (savedId && works.some((w) => w.id === savedId) ? savedId : works[0]?.id) ?? null

      if (targetId) {
        const hydrated = await api.getWork(targetId)
        applyHydratedWork(hydrated)
      }
    } catch (err) {
      console.error('[store] bootstrapOnline failed:', err)
    } finally {
      setLoadingWork(false)
    }
  }, [applyHydratedWork])

  // 启动探测后端是否在线
  useEffect(() => {
    let cancelled = false
    void (async () => {
      const health = await api.checkHealth()
      if (cancelled || !health?.ok) return
      setBackendConnected(true)
      backendConnectedRef.current = true
      setCapabilities(health.capabilities)
      await bootstrapOnline()
    })()
    return () => {
      cancelled = true
    }
  }, [bootstrapOnline])

  /* ── 账号与多作品切换 ─────────────────────────────────── */

  const selectWork = useCallback(
    async (workId: string) => {
      if (!backendConnectedRef.current) return
      setLoadingWork(true)
      try {
        const hydrated = await api.getWork(workId)
        applyHydratedWork(hydrated)
      } catch (err) {
        showToast((err as Error).message || '加载作品失败', 'info')
      } finally {
        setLoadingWork(false)
      }
    },
    [applyHydratedWork, showToast]
  )

  const deleteWork = useCallback(
    async (workId: string) => {
      if (!backendConnectedRef.current) return
      try {
        await api.deleteWork(workId)
        const { works } = await api.listWorks()
        setWorksList(works)
        if (activeWorkIdRef.current === workId) {
          if (works[0]) {
            const hydrated = await api.getWork(works[0].id)
            applyHydratedWork(hydrated)
          } else {
            const created = await api.createWork({ title: '新作品', template: '新闻作品集' })
            applyHydratedWork(created)
            const nextList = await api.listWorks()
            setWorksList(nextList.works)
          }
        }
        showToast('作品已删除')
      } catch (err) {
        showToast((err as Error).message || '删除失败', 'info')
      }
    },
    [applyHydratedWork, showToast]
  )

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await api.login({ email, password })
      setUser(res.user)
      await bootstrapOnline()
      showToast(`欢迎回来，${res.user.displayName}`)
    },
    [bootstrapOnline, showToast]
  )

  const register = useCallback(
    async (email: string, password: string, displayName?: string) => {
      const res = await api.register({ email, password, displayName })
      setUser(res.user)
      await bootstrapOnline()
      showToast(`账号注册成功，已保留当前工作区作品`)
    },
    [bootstrapOnline, showToast]
  )

  const logout = useCallback(async () => {
    await api.logout()
    await bootstrapOnline()
    showToast('已退出账号，切换至新访客工作区', 'info')
  }, [bootstrapOnline, showToast])

  /* ── 核心业务动作（在线优先 / 离线回退） ───────────────── */

  const createWork = useCallback(
    async (name: string, template: string): Promise<boolean> => {
      if (backendConnectedRef.current) {
        setLoadingWork(true)
        try {
          const hydrated = await api.createWork({ title: name, template })
          applyHydratedWork(hydrated)
          await refreshWorks()
          return true
        } catch (err) {
          showToast((err as Error).message || '创建作品失败', 'info')
          return false
        } finally {
          setLoadingWork(false)
        }
      }

      clearAllWorkTimers()
      setWorkTitle(name)
      setWorkTemplate(template)
      setDraft(true)
      setMaterialsState([])
      setChaptersList(chaptersSeed)
      setCoversList(coverCandidatesSeed)
      setOutlineStepState(1)
      setOutlineConfirmed(false)
      setOutlineSummary('')
      setOutlineSuggestions([])
      setComposeChapter('c1')
      setChapterModes(Object.fromEntries(chaptersSeed.map((c) => [c.id, 'assist' as ComposeMode])))
      setRecycled([])
      setUploads([])
      setCustomTags({})
      setContentState({})
      setVersions({})
      setErrata([])
      setProofPhase('idle')
      setProofProgress(0)
      setCoverState('')
      setAudioState(allPendingAudio(chaptersSeed))
      setAudioUrls({})
      setPdfConfirmedAt(null)
      return true
    },
    [applyHydratedWork, clearAllWorkTimers, refreshWorks, showToast]
  )

  const setOutlineStep = useCallback((s: 1 | 2) => {
    setOutlineStepState(s)
    if (backendConnectedRef.current && activeWorkIdRef.current) {
      void api.patchWork(activeWorkIdRef.current, { outlineStep: s }).catch(() => {})
    }
  }, [])

  const confirmOutline = useCallback(() => {
    setOutlineConfirmed(true)
    if (backendConnectedRef.current && activeWorkIdRef.current) {
      void api.patchWork(activeWorkIdRef.current, { outlineConfirmed: true }).catch(() => {})
    }
  }, [])

  const applyOutline = useCallback(
    async (payload: {
      outlineText: string
      mode: string
      composeMode: ComposeMode
      direction: string
      prompt?: string
      saveAsNewWork?: boolean
    }) => {
      if (backendConnectedRef.current && activeWorkIdRef.current) {
        const prevWorkId = activeWorkIdRef.current
        const hydrated = await api.applyOutline(prevWorkId, payload)
        applyHydratedWork(hydrated)
        await refreshWorks()
        if (hydrated.work.id !== prevWorkId) {
          showToast(`已另存为新作品《${hydrated.work.title}》（共 ${hydrated.chapters.length} 章），原作品已完整保留`)
        } else {
          showToast(`已将大纲写入真实目录（共 ${hydrated.chapters.length} 章）`)
        }
        return
      }
      setOutlineStepState(2)
    },
    [applyHydratedWork, refreshWorks, showToast]
  )

  const saveChapters = useCallback(
    async (
      nextChapters: Array<{ id?: string; no: string; title: string; intro?: string }>,
      confirm?: boolean
    ) => {
      if (backendConnectedRef.current && activeWorkIdRef.current) {
        const hydrated = await api.saveChapters(activeWorkIdRef.current, nextChapters, confirm)
        applyHydratedWork(hydrated)
        await refreshWorks()
        return
      }
      setChaptersList((prev) =>
        nextChapters.map((c, idx) => {
          const old = prev.find((p) => p.id === c.id)
          return (
            old ?? {
              id: c.id || `extra-${idx}`,
              no: c.no,
              title: c.title,
              intro: c.intro || '',
              words: 0,
              audio: { duration: '00:00', status: 'pending' },
              illustration: c.title.slice(0, 6),
              illustrationImg: chaptersSeed[0].illustrationImg,
            }
          )
        })
      )
      if (confirm) setOutlineConfirmed(true)
    },
    [applyHydratedWork, refreshWorks]
  )

  const recycle = useCallback((id: string) => {
    setRecycled((prev) => (prev.includes(id) ? prev : [...prev, id]))
    if (backendConnectedRef.current && activeWorkIdRef.current) {
      void api.patchMaterial(activeWorkIdRef.current, id, { recycled: true }).then(() => refreshWorks()).catch(() => {})
    }
  }, [refreshWorks])

  const restore = useCallback((id: string) => {
    setRecycled((prev) => prev.filter((x) => x !== id))
    if (backendConnectedRef.current && activeWorkIdRef.current) {
      void api.patchMaterial(activeWorkIdRef.current, id, { recycled: false }).then(() => refreshWorks()).catch(() => {})
    }
  }, [refreshWorks])

  const deleteMaterial = useCallback(
    async (id: string) => {
      setRecycled((prev) => prev.filter((x) => x !== id))
      setMaterialsState((prev) => prev.filter((m) => m.id !== id))
      if (backendConnectedRef.current && activeWorkIdRef.current) {
        try {
          await api.deleteMaterial(activeWorkIdRef.current, id)
          await refreshWorks()
        } catch (err) {
          showToast((err as Error).message || '彻底删除失败', 'info')
        }
      }
    },
    [refreshWorks, showToast]
  )

  const addUploads = useCallback(
    (names: string[]) => {
      if (!names.length) return
      const added = names.map((name) => ({
        id: `u${++uploadSeq.current}`,
        name,
        status: 'extracting' as UploadStatus,
      }))
      setUploads((prev) => [...prev, ...added])
      const ids = new Set(added.map((a) => a.id))
      scheduleTimeout(() => {
        setUploads((prev) => prev.map((u) => (ids.has(u.id) ? { ...u, status: 'done' } : u)))
      }, 1800)
    },
    [scheduleTimeout]
  )

  const uploadFiles = useCallback(
    async (files: File[]) => {
      if (!files.length) return
      if (!backendConnectedRef.current || !activeWorkIdRef.current) {
        addUploads(files.map((f) => f.name))
        return
      }
      const placeholders = files.map((f) => ({
        id: `u${++uploadSeq.current}`,
        name: f.name,
        status: 'extracting' as UploadStatus,
      }))
      const ids = new Set(placeholders.map((p) => p.id))
      setUploads((prev) => [...prev, ...placeholders])
      try {
        const res = await api.uploadMaterials(activeWorkIdRef.current, files)
        setUploads((prev) => prev.filter((u) => !ids.has(u.id)))
        setMaterialsState((prev) => [...prev, ...res.materials])
        const dupCount = res.materials.filter((m) => m.duplicated).length
        showToast(
          dupCount
            ? `已解析入库 ${res.materials.length} 篇稿件（检出 ${dupCount} 篇疑似重复）`
            : `已解析并入库 ${res.materials.length} 篇稿件`
        )
        await refreshWorks()
      } catch (err) {
        setUploads((prev) => prev.filter((u) => !ids.has(u.id)))
        showToast((err as Error).message || '文件上传解析失败', 'info')
      }
    },
    [addUploads, refreshWorks, showToast]
  )

  const addCustomTag = useCallback((materialId: string, rawTag: string) => {
    const tag = rawTag.trim()
    if (!tag) return
    setCustomTags((prev) => {
      const existing = prev[materialId] ?? []
      if (existing.includes(tag)) return prev
      return { ...prev, [materialId]: [...existing, tag] }
    })
    if (backendConnectedRef.current && activeWorkIdRef.current) {
      void api.patchMaterial(activeWorkIdRef.current, materialId, { addCustomTag: tag }).catch(() => {})
    }
  }, [])

  const setChapterMode = useCallback((chapterId: string, mode: ComposeMode) => {
    setChapterModes((prev) => ({ ...prev, [chapterId]: mode }))
    if (backendConnectedRef.current && activeWorkIdRef.current) {
      void api.saveChapterContent(activeWorkIdRef.current, chapterId, { composeMode: mode }).catch(() => {})
    }
  }, [])

  const setContent = useCallback((chapterId: string, html: string) => {
    setContentState((prev) => ({ ...prev, [chapterId]: html }))
    setChaptersList((prev) =>
      prev.map((c) => (c.id === chapterId ? { ...c, words: countWords(html), contentHtml: html } : c))
    )
    if (backendConnectedRef.current && activeWorkIdRef.current) {
      const wid = activeWorkIdRef.current
      pendingContentSaves.current.set(chapterId, { workId: wid, chapterId, html })
      const oldTimer = saveContentTimers.current.get(chapterId)
      if (oldTimer) clearTimeout(oldTimer)
      const timer = setTimeout(() => {
        saveContentTimers.current.delete(chapterId)
        pendingContentSaves.current.delete(chapterId)
        void api.saveChapterContent(wid, chapterId, { contentHtml: html }).catch(() => {})
      }, 650)
      saveContentTimers.current.set(chapterId, timer)
    }
  }, [])

  const saveVersion = useCallback(
    (chapterId: string, html: string, note = '手动保存当前版本') => {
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
      if (backendConnectedRef.current && activeWorkIdRef.current) {
        const wid = activeWorkIdRef.current
        void api
          .saveVersion(wid, chapterId, html, note)
          .then((res) => {
            setVersions((prev) => ({
              ...prev,
              [chapterId]: (prev[chapterId] ?? []).map((v) =>
                v.id === entry.id ? res.version : v
              ),
            }))
          })
          .catch(() => {})
      }
      return entry
    },
    [versions]
  )

  const restoreVersion = useCallback(
    (chapterId: string, versionId: string) => {
      const target = (versions[chapterId] ?? []).find((v) => v.id === versionId)
      if (!target) return null
      setContentState((prev) => ({ ...prev, [chapterId]: target.html }))
      if (backendConnectedRef.current && activeWorkIdRef.current) {
        void api.restoreVersion(activeWorkIdRef.current, chapterId, versionId).catch(() => {})
      }
      return target.html
    },
    [versions]
  )

  const runAiCompose = useCallback(
    async (
      chapterId: string,
      payload: { action: string; selectedText?: string; surroundingText?: string; customPrompt?: string },
      signal?: AbortSignal
    ) => {
      if (!backendConnectedRef.current || !activeWorkIdRef.current) return null
      const res = await api.runComposeAi(activeWorkIdRef.current, chapterId, payload, signal)
      if (res.notice) showToast(res.notice, 'info')
      return res
    },
    [showToast]
  )

  const startProofread = useCallback(() => {
    if (proofTimer.current) clearInterval(proofTimer.current)
    setErrata([])
    setProofPhase('running')
    setProofProgress(5)
    setProofCurrentChapter('')

    if (backendConnectedRef.current && activeWorkIdRef.current) {
      const wid = activeWorkIdRef.current
      void (async () => {
        try {
          await api.startProofread(wid)
          startProofreadPoll(wid)
        } catch (err) {
          setProofPhase('idle')
          showToast((err as Error).message || '提交审校失败', 'info')
        }
      })()
      return
    }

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
  }, [showToast, startProofreadPoll])

  const setCover = useCallback((id: string) => {
    setCoverState(id)
    if (backendConnectedRef.current && activeWorkIdRef.current) {
      void api.patchWork(activeWorkIdRef.current, { selectedCoverId: id }).then(() => refreshWorks()).catch(() => {})
    }
  }, [refreshWorks])

  const regenerateCovers = useCallback(async () => {
    if (!backendConnectedRef.current || !activeWorkIdRef.current) {
      showToast('已重新生成 3 款封面候选')
      return
    }
    setGeneratingCovers(true)
    try {
      const res = await api.generateCovers(activeWorkIdRef.current)
      setCoversList(res.covers)
      if (!cover && res.covers[0]) setCoverState(res.covers[0].id)
      showToast(res.notice || '已重新生成 3 款新封面候选', res.notice ? 'info' : 'success')
      await refreshWorks()
    } catch (err) {
      showToast((err as Error).message || '封面生成失败', 'info')
    } finally {
      setGeneratingCovers(false)
    }
  }, [cover, refreshWorks, showToast])

  const regenIllustration = useCallback(
    async (chapterId: string) => {
      if (!backendConnectedRef.current || !activeWorkIdRef.current) {
        showToast('本章语义插画已重新生成')
        return
      }
      try {
        const res = await api.generateIllustration(activeWorkIdRef.current, chapterId)
        setChaptersList((prev) =>
          prev.map((c) =>
            c.id === chapterId
              ? { ...c, illustrationImg: res.illustrationImg, illustrationIsAi: res.illustrationIsAi }
              : c
          )
        )
        showToast(res.notice || '章节 AI 插画已重新生成并保存', res.notice ? 'info' : 'success')
      } catch (err) {
        showToast((err as Error).message || '插画生成失败', 'info')
      }
    },
    [showToast]
  )

  const regenAllIllustrations = useCallback(async () => {
    if (!backendConnectedRef.current || !activeWorkIdRef.current) {
      showToast('全书章节语义插画已重新生成')
      return
    }
    const wid = activeWorkIdRef.current
    const targets = chaptersList
    if (!targets.length) return
    let okCount = 0
    const results = await Promise.allSettled(
      targets.map(async (ch) => {
        const res = await api.generateIllustration(wid, ch.id)
        return { ...res, chapterId: ch.id }
      })
    )
    const updates = new Map<string, { illustrationImg: string; illustrationIsAi: boolean }>()
    for (const r of results) {
      if (r.status === 'fulfilled') {
        okCount++
        updates.set(r.value.chapterId, {
          illustrationImg: r.value.illustrationImg,
          illustrationIsAi: r.value.illustrationIsAi,
        })
      }
    }
    if (updates.size > 0) {
      setChaptersList((prev) =>
        prev.map((c) => {
          const hit = updates.get(c.id)
          return hit ? { ...c, ...hit } : c
        })
      )
    }
    if (okCount === targets.length) {
      showToast(`全书 ${okCount} 章专属 AI 插画已全部生成并保存`)
    } else if (okCount > 0) {
      showToast(`已生成 ${okCount}/${targets.length} 章插画，其余章节可单独重试`, 'info')
    } else {
      showToast('批量生成插画失败，请稍后重试', 'info')
    }
  }, [chaptersList, showToast])

  const setVoicePreset = useCallback((voice: string) => {
    setVoicePresetState(voice)
    if (backendConnectedRef.current && activeWorkIdRef.current) {
      void api.patchWork(activeWorkIdRef.current, { voicePreset: voice }).catch(() => {})
    }
  }, [])

  const regenAudio = useCallback(
    async (chapterId: string): Promise<void> => {
      setAudioState((prev) => ({ ...prev, [chapterId]: 'pending' }))
      if (backendConnectedRef.current && activeWorkIdRef.current) {
        const wid = activeWorkIdRef.current
        try {
          const res = await api.generateChapterAudio(wid, chapterId, voicePreset)
          setAudioState((prev) => ({ ...prev, [chapterId]: 'ready' }))
          setAudioUrls((prev) => ({ ...prev, [chapterId]: res.audio.url }))
          setAudioDurations((prev) => ({ ...prev, [chapterId]: res.audio.duration }))
          setChaptersList((prev) =>
            prev.map((c) => (c.id === chapterId ? { ...c, audio: res.audio } : c))
          )
          showToast(res.notice || `章节有声合成完成（${res.audio.duration}）`, res.notice ? 'info' : 'success')
          await refreshWorks()
        } catch (err) {
          showToast((err as Error).message || '章节音频合成失败', 'info')
        }
        return
      }

      await new Promise<void>((resolve) => {
        scheduleTimeout(() => {
          setAudioState((prev) => ({ ...prev, [chapterId]: 'ready' }))
          resolve()
        }, 1800)
      })
    },
    [refreshWorks, scheduleTimeout, showToast, voicePreset]
  )

  const readyAllAudio = useCallback(async (): Promise<void> => {
    setAudioState(allPendingAudio(chaptersList))
    if (backendConnectedRef.current && activeWorkIdRef.current) {
      const wid = activeWorkIdRef.current
      try {
        const res = await api.generateAllAudio(wid, voicePreset)
        const nextState: Record<string, 'ready' | 'pending'> = {}
        const nextUrls: Record<string, string> = {}
        const nextDurs: Record<string, string> = {}
        for (const [cid, info] of Object.entries(res.audioByChapter)) {
          nextState[cid] = 'ready'
          nextUrls[cid] = info.url
          nextDurs[cid] = info.duration
        }
        setAudioState((prev) => ({ ...prev, ...nextState }))
        setAudioUrls((prev) => ({ ...prev, ...nextUrls }))
        setAudioDurations((prev) => ({ ...prev, ...nextDurs }))
        setChaptersList((prev) =>
          prev.map((c) => (res.audioByChapter[c.id] ? { ...c, audio: res.audioByChapter[c.id] } : c))
        )
        showToast(res.notice || '全书章节有声读物已全部合成就绪', res.notice ? 'info' : 'success')
        await refreshWorks()
      } catch (err) {
        showToast((err as Error).message || '批量合成有声失败', 'info')
      }
      return
    }

    await new Promise<void>((resolve) => {
      scheduleTimeout(() => {
        setAudioState(Object.fromEntries(chaptersList.map((c) => [c.id, 'ready' as const])))
        resolve()
      }, 1800)
    })
  }, [chaptersList, refreshWorks, scheduleTimeout, showToast, voicePreset])

  const confirmPdf = useCallback(() => {
    const ts = nowText()
    setPdfConfirmedAt(ts)
    if (backendConnectedRef.current && activeWorkIdRef.current) {
      void api.patchWork(activeWorkIdRef.current, { pdfConfirmedAt: ts }).catch(() => {})
    }
  }, [])

  const updateSharePin = useCallback(
    async (pin: string | null) => {
      if (!backendConnectedRef.current || !activeWorkIdRef.current) {
        setHasSharePin(Boolean(pin))
        return
      }
      const hydrated = await api.patchWork(activeWorkIdRef.current, { sharePin: pin })
      setHasSharePin(hydrated.work.hasSharePin)
      showToast(pin ? '已启用 H5 访问密码保护' : '已取消 H5 访问密码限制')
    },
    [showToast]
  )

  /* ── 派生：完成条件（唯一口径 + 顺序闸门） ───────────────── */

  const materialPool = useMemo(
    () => (backendConnected ? materialsState : draft ? [] : materialSeed),
    [backendConnected, draft, materialsState]
  )

  const completion = useMemo<Record<StepId, boolean>>(() => {
    const activeMaterials =
      materialPool.filter((m) => !recycled.includes(m.id)).length +
      uploads.filter((u) => u.status === 'done').length
    const allChaptersWritten =
      chaptersList.length > 0 && chaptersList.every((c) => countWords(content[c.id] ?? '') > 40)
    const errataDone = proofPhase === 'done'
    const audioReady =
      chaptersList.length > 0 && chaptersList.every((c) => audioState[c.id] === 'ready')
    const isThemeCreationReady =
      outlineConfirmed && Object.values(chapterModes).some((m) => m === 'create')
    const own: Record<StepId, boolean> = {
      materials: activeMaterials > 0 || isThemeCreationReady,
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
  }, [materialPool, recycled, uploads, chaptersList, content, proofPhase, audioState, cover, outlineConfirmed, chapterModes])

  const goNextHint = useCallback((from: StepId) => {
    const idx = STEP_ORDER.indexOf(from)
    const next = STEP_ORDER[idx + 1]
    return next ? stepName(next) : ''
  }, [])

  const bundleDownloadUrl =
    backendConnected && activeWorkId ? apiUrl(`/api/works/${activeWorkId}/deliverables/bundle`) : null
  const bookHtmlDownloadUrl =
    backendConnected && activeWorkId ? apiUrl(`/api/works/${activeWorkId}/deliverables/book-html`) : null
  const annotatedHtmlDownloadUrl =
    backendConnected && activeWorkId ? apiUrl(`/api/works/${activeWorkId}/deliverables/annotated-html`) : null

  const value = useMemo<DemoStore>(
    () => ({
      backendConnected,
      loadingWork,
      user,
      capabilities,
      worksList,
      activeWorkId,
      shareCode,
      hasSharePin,
      selectWork,
      deleteWork,
      refreshWorks,
      login,
      register,
      logout,

      workTitle,
      workAuthor,
      workAuthorRole,
      workTemplate,
      workTheme,
      draft,
      materialPool,
      chaptersList,
      coversList,
      createWork,

      toast,
      showToast,
      dismissToast,
      completion,
      goNextHint,

      chapterModes,
      setChapterMode,
      composeChapter,
      setComposeChapter,
      outlineStep,
      setOutlineStep,
      outlineConfirmed,
      confirmOutline,
      outlineSummary,
      outlineSuggestions,
      applyOutline,
      saveChapters,

      recycled,
      recycle,
      restore,
      deleteMaterial,
      uploads,
      addUploads,
      uploadFiles,
      customTags,
      addCustomTag,

      content,
      setContent,
      versions,
      saveVersion,
      restoreVersion,
      runAiCompose,

      errata,
      proofPhase,
      proofProgress,
      proofCurrentChapter,
      startProofread,

      cover,
      setCover,
      generatingCovers,
      regenerateCovers,
      regenIllustration,
      regenAllIllustrations,
      voicePreset,
      setVoicePreset,
      audioState,
      audioUrls,
      audioDurations,
      regenAudio,
      readyAllAudio,
      pdfConfirmedAt,
      confirmPdf,
      updateSharePin,
      bundleDownloadUrl,
      bookHtmlDownloadUrl,
      annotatedHtmlDownloadUrl,
    }),
    [
      backendConnected, loadingWork, user, capabilities, worksList, activeWorkId,
      shareCode, hasSharePin, selectWork, deleteWork, refreshWorks, login, register, logout,
      workTitle, workAuthor, workAuthorRole, workTemplate, workTheme, draft,
      materialPool, chaptersList, coversList, createWork,
      toast, showToast, dismissToast, completion, goNextHint,
      chapterModes, setChapterMode, composeChapter, outlineStep, setOutlineStep,
      outlineConfirmed, confirmOutline, outlineSummary, outlineSuggestions, applyOutline, saveChapters,
      recycled, recycle, restore, deleteMaterial, uploads, addUploads, uploadFiles, customTags, addCustomTag,
      content, setContent, versions, saveVersion, restoreVersion, runAiCompose,
      errata, proofPhase, proofProgress, proofCurrentChapter, startProofread,
      cover, setCover, generatingCovers, regenerateCovers, regenIllustration, regenAllIllustrations,
      voicePreset, setVoicePreset, audioState, audioUrls, audioDurations,
      regenAudio, readyAllAudio, pdfConfirmedAt, confirmPdf, updateSharePin,
      bundleDownloadUrl, bookHtmlDownloadUrl, annotatedHtmlDownloadUrl,
    ]
  )

  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>
}

export function useDemo() {
  const ctx = useContext(DemoContext)
  if (!ctx) throw new Error('useDemo 必须在 DemoProvider 内使用')
  return ctx
}
