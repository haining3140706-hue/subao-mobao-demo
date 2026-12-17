import type {
  Chapter,
  ComposeMode,
  CoverCandidate,
  ErrataItem,
  Material,
  ServerCapabilities,
  SessionUser,
  WorkSummary,
} from '@/types'

const API_BASE = (import.meta.env.VITE_API_BASE || '').replace(/\/+$/, '')

export const apiUrl = (path: string) => `${API_BASE}${path}`

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(apiUrl(path), {
    credentials: 'include',
    ...init,
    headers: {
      ...(init?.body && !(init.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const msg = (data as { error?: string }).error || `请求失败 (${res.status})`
    const err = new Error(msg) as Error & { status?: number; payload?: unknown }
    err.status = res.status
    err.payload = data
    throw err
  }
  return data as T
}

export interface HydratedWorkPayload {
  work: {
    id: string
    title: string
    author: string
    authorRole: string
    template: string
    theme: string
    draft: boolean
    shareCode: string
    hasSharePin: boolean
    outlineStep: 1 | 2
    outlineConfirmed: boolean
    selectedCoverId: string
    voicePreset: string
    pdfConfirmedAt: string | null
    outlineSummary?: string
    outlineSuggestions?: string[]
    updatedAt: string
  }
  materials: Material[]
  chapters: Chapter[]
  versionsByChapter: Record<string, Array<{ id: string; label: string; time: string; note: string; html: string }>>
  proofread: {
    id: string | null
    phase: 'idle' | 'running' | 'done' | 'error'
    progress: number
    currentChapter: string
    errorMessage: string | null
  }
  errata: ErrataItem[]
  covers: CoverCandidate[]
}

export const api = {
  async checkHealth(): Promise<{ ok: boolean; capabilities: ServerCapabilities } | null> {
    try {
      const ctrl = new AbortController()
      const timer = setTimeout(() => ctrl.abort(), 2200)
      const res = await fetch(apiUrl('/api/health'), { credentials: 'include', signal: ctrl.signal })
      clearTimeout(timer)
      if (!res.ok) return null
      const ct = res.headers.get('content-type') || ''
      if (!ct.includes('application/json')) return null
      const data = (await res.json()) as { ok?: boolean; capabilities?: ServerCapabilities }
      if (!data.ok || !data.capabilities) return null
      return { ok: true, capabilities: data.capabilities }
    } catch {
      return null
    }
  },

  /* ── Auth ── */
  getMe: () => requestJson<{ user: SessionUser; capabilities: ServerCapabilities }>('/api/auth/me'),
  register: (body: { email: string; password: string; displayName?: string }) =>
    requestJson<{ user: SessionUser }>('/api/auth/register', { method: 'POST', body: JSON.stringify(body) }),
  login: (body: { email: string; password: string }) =>
    requestJson<{ user: SessionUser }>('/api/auth/login', { method: 'POST', body: JSON.stringify(body) }),
  logout: () => requestJson<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  /* ── Works ── */
  listWorks: () => requestJson<{ works: WorkSummary[] }>('/api/works'),
  createWork: (body: { title: string; template: string; author?: string; theme?: string }) =>
    requestJson<HydratedWorkPayload>('/api/works', { method: 'POST', body: JSON.stringify(body) }),
  getWork: (workId: string) => requestJson<HydratedWorkPayload>(`/api/works/${workId}`),
  patchWork: (workId: string, body: Record<string, unknown>) =>
    requestJson<HydratedWorkPayload>(`/api/works/${workId}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteWork: (workId: string) =>
    requestJson<{ ok: boolean }>(`/api/works/${workId}`, { method: 'DELETE' }),

  /* ── Materials ── */
  uploadMaterials: (workId: string, files: File[]) => {
    const fd = new FormData()
    files.forEach((f) => fd.append('files', f))
    return requestJson<{ materials: Material[] }>(`/api/works/${workId}/materials/upload`, {
      method: 'POST',
      body: fd,
    })
  },
  patchMaterial: (workId: string, matId: string, body: { recycled?: boolean; addCustomTag?: string; chapterId?: string | null }) =>
    requestJson<{ ok: boolean }>(`/api/works/${workId}/materials/${matId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteMaterial: (workId: string, matId: string) =>
    requestJson<{ ok: boolean }>(`/api/works/${workId}/materials/${matId}`, {
      method: 'DELETE',
    }),

  /* ── Outline & Chapters ── */
  async streamOutline(
    workId: string,
    body: { mode: string; direction: string; prompt?: string },
    onChunk: (delta: string) => void,
    signal?: AbortSignal
  ): Promise<{ provider: string }> {
    const res = await fetch(apiUrl(`/api/works/${workId}/outline/stream`), {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    })
    if (!res.ok || !res.body) {
      throw new Error(`流式大纲请求失败 (${res.status})`)
    }
    const reader = res.body.getReader()
    const decoder = new TextDecoder('utf-8')
    let buf = ''
    let provider = 'deepseek'
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buf += decoder.decode(value, { stream: true })
      const blocks = buf.split('\n\n')
      buf = blocks.pop() ?? ''
      for (const block of blocks) {
        const lines = block.split('\n')
        const ev = lines.find((l) => l.startsWith('event:'))?.slice(6).trim()
        const dataLine = lines.find((l) => l.startsWith('data:'))?.slice(5).trim()
        if (!dataLine) continue
        try {
          const parsed = JSON.parse(dataLine) as { delta?: string; provider?: string; error?: string }
          if (ev === 'chunk' && parsed.delta) onChunk(parsed.delta)
          if (ev === 'done' && parsed.provider) provider = parsed.provider
          if (ev === 'error' && parsed.error) throw new Error(parsed.error)
        } catch (err) {
          if (ev === 'error') throw err
        }
      }
    }
    return { provider }
  },

  applyOutline: (
    workId: string,
    body: {
      outlineText: string
      mode: string
      composeMode: ComposeMode
      direction: string
      prompt?: string
      saveAsNewWork?: boolean
    }
  ) =>
    requestJson<HydratedWorkPayload>(`/api/works/${workId}/outline/apply`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  saveChapters: (
    workId: string,
    chapters: Array<{ id?: string; no: string; title: string; intro?: string }>,
    outlineConfirmed?: boolean
  ) =>
    requestJson<HydratedWorkPayload>(`/api/works/${workId}/chapters`, {
      method: 'PUT',
      body: JSON.stringify({ chapters, outlineConfirmed }),
    }),

  saveChapterContent: (
    workId: string,
    chapterId: string,
    body: { contentHtml?: string; composeMode?: ComposeMode; title?: string; intro?: string }
  ) =>
    requestJson<{ ok: boolean; words: number }>(`/api/works/${workId}/chapters/${chapterId}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),

  runComposeAi: (
    workId: string,
    chapterId: string,
    body: { action: string; selectedText?: string; surroundingText?: string; customPrompt?: string },
    signal?: AbortSignal
  ) =>
    requestJson<{ text: string; html?: string; provider: string; notice?: string }>(
      `/api/works/${workId}/chapters/${chapterId}/ai`,
      { method: 'POST', body: JSON.stringify(body), signal }
    ),

  saveVersion: (workId: string, chapterId: string, html: string, note?: string) =>
    requestJson<{ version: { id: string; label: string; time: string; note: string; html: string } }>(
      `/api/works/${workId}/chapters/${chapterId}/versions`,
      { method: 'POST', body: JSON.stringify({ html, note }) }
    ),

  restoreVersion: (workId: string, chapterId: string, versionId: string) =>
    requestJson<{ html: string; label: string }>(
      `/api/works/${workId}/chapters/${chapterId}/versions/${versionId}/restore`,
      { method: 'POST' }
    ),

  /* ── Proofread ── */
  startProofread: (workId: string) =>
    requestJson<{ jobId: string; phase: string; progress: number }>(`/api/works/${workId}/proofread`, {
      method: 'POST',
    }),
  getProofreadStatus: (workId: string) =>
    requestJson<{
      jobId?: string
      phase: 'idle' | 'running' | 'done' | 'error'
      progress: number
      currentChapter: string
      errorMessage?: string | null
      errata: ErrataItem[]
    }>(`/api/works/${workId}/proofread/status`),

  /* ── Produce (Covers / Illustrations / TTS) ── */
  generateCovers: (workId: string) =>
    requestJson<{ covers: CoverCandidate[]; provider: string; notice?: string }>(
      `/api/works/${workId}/covers/generate`,
      { method: 'POST' }
    ),

  generateIllustration: (workId: string, chapterId: string) =>
    requestJson<{ chapterId: string; illustrationImg: string; illustrationIsAi: boolean; provider: string; notice?: string }>(
      `/api/works/${workId}/chapters/${chapterId}/illustration`,
      { method: 'POST' }
    ),

  generateChapterAudio: (workId: string, chapterId: string, voicePreset: string) =>
    requestJson<{
      chapterId: string
      audio: { status: 'ready'; url: string; duration: string }
      provider: string
      notice?: string
    }>(`/api/works/${workId}/chapters/${chapterId}/audio`, {
      method: 'POST',
      body: JSON.stringify({ voicePreset }),
    }),

  generateAllAudio: (workId: string, voicePreset: string) =>
    requestJson<{
      audioByChapter: Record<string, { status: 'ready'; url: string; duration: string }>
      notice?: string
    }>(`/api/works/${workId}/audio/generate-all`, {
      method: 'POST',
      body: JSON.stringify({ voicePreset }),
    }),

  /* ── Public H5 Reader ── */
  getPublicReader: (shareCode: string, pin?: string) =>
    requestJson<{
      work: {
        id: string
        title: string
        author: string
        authorRole: string
        template: string
        theme: string
        shareCode: string
        coverUrl: string
      }
      chapters: Chapter[]
    }>(`/api/public/reader/${encodeURIComponent(shareCode)}${pin ? `?pin=${encodeURIComponent(pin)}` : ''}`),
}
