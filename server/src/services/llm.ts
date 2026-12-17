import { config } from '../config.js'
import {
  buildComposeActionPrompts,
  buildComposeDraftPrompts,
  buildCoverArtDirectorPrompts,
  buildIllustrationArtDirectorPrompts,
  buildOutlinePrompts,
  buildProofreadPrompts,
  type OutlinePromptMaterial,
} from './prompts.js'

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

function chatEndpoint(): string {
  const base = config.llm.baseUrl.replace(/\/+$/, '')
  return base.endsWith('/v1') ? `${base}/chat/completions` : `${base}/v1/chat/completions`
}

export async function callLlmComplete(
  messages: ChatMessage[],
  opts?: { temperature?: number; maxTokens?: number; jsonMode?: boolean; reasoningEffort?: 'low' | 'high'; signal?: AbortSignal }
): Promise<string> {
  if (!config.llm.apiKey) {
    throw new Error('LLM_NOT_CONFIGURED')
  }

  const isReasoningModel = /deepseek-flash|deepseek-v4|reasoner/i.test(config.llm.model)
  const body: Record<string, unknown> = {
    model: config.llm.model,
    messages,
    temperature: opts?.temperature ?? 0.65,
    max_tokens: Math.max(opts?.maxTokens ?? 4096, isReasoningModel ? 8192 : 0),
    stream: false,
  }
  if (isReasoningModel) {
    body.reasoning_effort = opts?.reasoningEffort ?? 'low'
  }
  if (opts?.jsonMode) {
    body.response_format = { type: 'json_object' }
  }

  const res = await fetch(chatEndpoint(), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.llm.apiKey}`,
    },
    body: JSON.stringify(body),
    signal: opts?.signal,
  })

  if (!res.ok) {
    const errText = await res.text().catch(() => '')
    throw new Error(`AI 编纂服务请求失败 (${res.status}): ${errText.slice(0, 200)}`)
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>
  }
  const content = data.choices?.[0]?.message?.content?.trim()
  if (!content) throw new Error('大模型返回内容为空')
  return content
}

export async function streamLlmChat(
  messages: ChatMessage[],
  onChunk: (delta: string) => Promise<void> | void,
  opts?: { temperature?: number; maxTokens?: number; reasoningEffort?: 'low' | 'high'; signal?: AbortSignal }
): Promise<string> {
  if (!config.llm.apiKey) {
    throw new Error('LLM_NOT_CONFIGURED')
  }

  const isReasoningModel = /deepseek-flash|deepseek-v4|reasoner/i.test(config.llm.model)
  const payloadBody: Record<string, unknown> = {
    model: config.llm.model,
    messages,
    temperature: opts?.temperature ?? 0.65,
    max_tokens: Math.max(opts?.maxTokens ?? 4096, isReasoningModel ? 8192 : 0),
    stream: true,
  }
  if (isReasoningModel) {
    payloadBody.reasoning_effort = opts?.reasoningEffort ?? 'low'
  }

  const res = await fetch(chatEndpoint(), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.llm.apiKey}`,
    },
    body: JSON.stringify(payloadBody),
    signal: opts?.signal,
  })

  if (!res.ok || !res.body) {
    const errText = await res.text().catch(() => '')
    throw new Error(`AI 大纲流式请求失败 (${res.status}): ${errText.slice(0, 200)}`)
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder('utf-8')
  let buffer = ''
  let full = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split(/\r?\n/)
    buffer = lines.pop() ?? ''
    for (const line of lines) {
      const trimmed = line.trim()
      if (!trimmed.startsWith('data:')) continue
      const payload = trimmed.slice(5).trim()
      if (!payload || payload === '[DONE]') continue
      try {
        const parsed = JSON.parse(payload) as {
          choices?: Array<{ delta?: { content?: string } }>
        }
        const delta = parsed.choices?.[0]?.delta?.content
        if (delta) {
          full += delta
          await onChunk(delta)
        }
      } catch {
        // 忽略不完整 JSON 行
      }
    }
  }
  return full
}

/* ── 1. 目录大纲流式生成 ────────────────────────────────────── */

export interface OutlineStreamInput {
  workTitle: string
  template: string
  mode: string
  direction: string
  prompt?: string
  materials: OutlinePromptMaterial[]
}

export async function generateOutlineStream(
  input: OutlineStreamInput,
  onChunk: (delta: string) => Promise<void> | void,
  signal?: AbortSignal
): Promise<{ text: string; provider: 'deepseek' | 'fallback' }> {
  if (config.llm.apiKey) {
    const messages = buildOutlinePrompts(input)
    const text = await streamLlmChat(messages, onChunk, { temperature: 0.6, maxTokens: 2800, signal })
    return { text, provider: 'deepseek' }
  }

  const isThemeMode = input.mode.includes('主题')
  const topicLabel = (input.prompt || input.direction || input.workTitle).trim()
  const displayTitle = isThemeMode ? topicLabel.slice(0, 18) : input.workTitle
  const sampleTitles = input.materials.map((m) => m.title).slice(0, 6)
  const fallback = [
    `《${displayTitle}》全书出版策划大纲\n\n`,
    `【策划主线】以「${topicLabel}」为叙事主轴，按 ${input.template} 出版体例编排，遵循真实素材优先与时间递进原则，兼顾文献价值与大众阅读节奏。\n\n`,
    `前言建议：缘起与编选说明\n`,
    `——说明全书时间跨度、观察视角与取材原则。\n\n`,
    `第一章  缘起与旧貌\n`,
    `· ${sampleTitles[0] || `${displayTitle}：最初的记忆与现场`}\n`,
    `· ${sampleTitles[1] || '老城肌理与历史起点'}\n`,
    `本章导读：从「${topicLabel}」的起点落笔，勾勒时代转折前的空间格局与生活底色。\n\n`,
    `第二章  人物与风骨\n`,
    `· ${sampleTitles[2] || '亲历者口述与细节特写'}\n`,
    `· ${sampleTitles[3] || '坚守与开拓者的故事'}\n`,
    `本章导读：聚焦关键亲历者的具体行止，以人物原声和日常切片折射时代精神。\n\n`,
    `第三章  变迁与年轮\n`,
    `· ${sampleTitles[4] || '关键转折年份的现场记录'}\n`,
    `· 新旧交替中的空间生长\n`,
    `本章导读：沿时间轴梳理城市与产业演进的关键节点，呈现宏观变迁的微观注脚。\n\n`,
    `第四章  烟火与日常\n`,
    `· ${sampleTitles[5] || '市井街巷与地方风物'}\n`,
    `· 细微处的人情冷暖\n`,
    `本章导读：落脚于市井烟火与生活细部，让全书在宏观纵深之外保有可触可感的温度。\n\n`,
    `第五章  回望与新声\n`,
    `· 当下回访与时代新篇\n`,
    `· 给后来者的城市注脚\n`,
    `本章导读：以当下视角回望来路，收束全书主旨，留下清醒而诚恳的时代记录。\n\n`,
    `后记建议：把日子写进时间里\n`,
    `【总编编排建议】\n`,
    `1. 建议按各章拟定篇目补充亲历者口述、老照片与档案年份核验。\n`,
    `2. 保持各章体量大致均衡，统一公历年份与计量数字体例。\n`,
  ]

  let full = ''
  for (const part of fallback) {
    if (signal?.aborted) break
    full += part
    await onChunk(part)
    await new Promise((r) => setTimeout(r, 80))
  }
  return { text: full, provider: 'fallback' }
}

/* ── 2. 编纂页 AI 改写 / 指令 / 初稿生成 ───────────────────── */

export interface ComposeAiInput {
  action: string
  workTitle: string
  template: string
  chapterTitle: string
  chapterIntro: string
  plannedSections?: string[]
  selectedText?: string
  surroundingText?: string
  materialExcerpts?: string[]
  customPrompt?: string
}

export async function runComposeAi(
  input: ComposeAiInput
): Promise<{ text: string; html?: string; provider: 'deepseek' | 'fallback'; notice?: string }> {
  const isDraft = input.action === 'draft' || input.action === '生成本章正文初稿'

  if (config.llm.apiKey) {
    if (isDraft) {
      const messages = buildComposeDraftPrompts({
        workTitle: input.workTitle,
        template: input.template,
        chapterTitle: input.chapterTitle,
        chapterIntro: input.chapterIntro,
        plannedSections: input.plannedSections,
        materialExcerpts: input.materialExcerpts ?? [],
      })
      const content = await callLlmComplete(messages, { temperature: 0.65, maxTokens: 2600 })
      const cleaned = content.replace(/^```html\s*/i, '').replace(/```$/i, '').trim()
      return { text: cleaned.replace(/<[^>]+>/g, ''), html: cleaned, provider: 'deepseek' }
    }

    const messages = buildComposeActionPrompts({
      action: input.action,
      workTitle: input.workTitle,
      template: input.template,
      chapterTitle: input.chapterTitle,
      chapterIntro: input.chapterIntro,
      selectedText: input.selectedText,
      surroundingText: input.surroundingText,
      customPrompt: input.customPrompt,
    })
    const text = await callLlmComplete(messages, { temperature: 0.55, maxTokens: 1400 })
    return { text: text.trim(), provider: 'deepseek' }
  }

  const src = (input.selectedText || input.surroundingText || input.chapterTitle).trim()
  if (isDraft) {
    const html = `<h2>${input.chapterTitle}</h2><blockquote>章节导读：${input.chapterIntro || '围绕本章主题展开现场记录与人物叙事。'}</blockquote><h3>一、缘起与现场</h3><p>围绕《${input.workTitle}》的脉络展开，「${input.chapterTitle}」以第一手观察与时间线索串联起记忆中的关键场景。【待作者补充：此处可填入具体年份、地点与亲历者原话】</p><p>（此为未配置大模型密钥时的本地样板；配置后将启用出版级编纂引擎。）</p>`
    return {
      text: html.replace(/<[^>]+>/g, ''),
      html,
      provider: 'fallback',
      notice: '未配置大模型密钥，已使用本地样板生成',
    }
  }

  let fallbackText = ''
  if (input.action === '要点提炼') {
    fallbackText = `· 主题聚焦：围绕「${input.chapterTitle}」展开核心记述\n· 事实保留：完整保留原文时间、人物与现场细节\n· 编辑建议：可补充当事人口述原话以增强现场质感`
  } else if (input.action === '缩写') {
    fallbackText = src.length > 36 ? `${src.slice(0, Math.ceil(src.length * 0.58))}。` : src
  } else if (input.action === '扩写' || input.action === '继续写' || input.action === '补充细节') {
    fallbackText = `${src}${src.endsWith('。') ? '' : '。'}细微的光影与声响落在街巷与器物之间，将彼时的日常质感留在了纸页上。`
  } else if (input.action === '生成章节导读') {
    fallbackText = `本章围绕「${input.chapterTitle}」展开，以平实克制的细节记录人物行止与时代变迁。`
  } else {
    fallbackText = `${src.replace(/非常|特别|十分/g, '')}（已按「${input.action}」优化语感）`
  }

  return {
    text: fallbackText,
    provider: 'fallback',
    notice: '未配置大模型密钥，当前为本地演示改写',
  }
}

/* ── 3. 智能审校（长章分块 + 三审三校 JSON + 本地国标规则回退） ── */

export interface ProofreadIssue {
  location: string
  type: '字词标点' | '事实疑点' | '体例格式' | '表述一致性' | '导向风险'
  quote: string
  suggestion: string
}

const VALID_TYPES = new Set<ProofreadIssue['type']>([
  '字词标点',
  '事实疑点',
  '体例格式',
  '表述一致性',
  '导向风险',
])

/** 将章节正文按段落边界切分为每块不超过 maxChars 字的块，并保留精确段号 */
function chunkParagraphs(paragraphs: string[], maxChars = 3600): Array<{ startPara: number; text: string }> {
  const chunks: Array<{ startPara: number; text: string }> = []
  let currentLines: string[] = []
  let currentLen = 0
  let startPara = 1

  paragraphs.forEach((p, idx) => {
    const paraNo = idx + 1
    const line = `【第${paraNo}段】${p}`
    if (currentLines.length > 0 && currentLen + line.length > maxChars) {
      chunks.push({ startPara, text: currentLines.join('\n') })
      currentLines = [line]
      currentLen = line.length
      startPara = paraNo
    } else {
      currentLines.push(line)
      currentLen += line.length + 1
    }
  })

  if (currentLines.length > 0) {
    chunks.push({ startPara, text: currentLines.join('\n') })
  }
  return chunks
}

export async function proofreadChapterText(input: {
  workTitle: string
  template?: string
  chapterLabel: string
  plainText: string
}): Promise<{ items: ProofreadIssue[]; provider: 'deepseek' | 'fallback' }> {
  const text = input.plainText.trim()
  if (!text) return { items: [], provider: config.llm.apiKey ? 'deepseek' : 'fallback' }

  const paragraphs = text.split(/\n+/).map((p) => p.trim()).filter(Boolean)

  if (config.llm.apiKey) {
    const chunks = chunkParagraphs(paragraphs, 3600)
    const collected: ProofreadIssue[] = []
    const seenQuotes = new Set<string>()

    for (let i = 0; i < chunks.length; i++) {
      const ch = chunks[i]
      const messages = buildProofreadPrompts({
        workTitle: input.workTitle,
        template: input.template || '新闻作品集',
        chapterLabel: input.chapterLabel,
        chunkText: ch.text,
        chunkIndex: i,
        totalChunks: chunks.length,
        startParagraphNo: ch.startPara,
      })

      const raw = await callLlmComplete(messages, {
        temperature: 0.15,
        maxTokens: 1600,
        jsonMode: true,
      })

      try {
        const jsonMatch = raw.match(/\{[\s\S]*\}/)
        const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : raw) as { items?: unknown[] }
        const list = Array.isArray(parsed.items) ? parsed.items : []
        for (const it of list) {
          const obj = it as Record<string, unknown>
          const rawType = String(obj.type || '字词标点') as ProofreadIssue['type']
          const quote = String(obj.quote || '').trim()
          const suggestion = String(obj.suggestion || '').trim()
          if (!quote || !suggestion || seenQuotes.has(quote)) continue
          seenQuotes.add(quote)
          collected.push({
            location: String(obj.location || `第${ch.startPara}段`),
            type: VALID_TYPES.has(rawType) ? rawType : '字词标点',
            quote,
            suggestion,
          })
        }
      } catch {
        // 单块解析异常不影响其余分块
      }
    }

    return { items: collected.slice(0, 10), provider: 'deepseek' }
  }

  // 无 API Key 时的真实规则审校（扫描全部段落）
  const items: ProofreadIssue[] = []
  paragraphs.forEach((p, idx) => {
    if (items.length >= 4) return
    const loc = `第${idx + 1}段`

    const cnYear = p.match(/[一二三四五六七八九〇零]{4}年/)
    if (cnYear && items.length < 4) {
      const start = Math.max(0, (cnYear.index ?? 0) - 6)
      items.push({
        location: loc,
        type: '体例格式',
        quote: p.slice(start, start + 22),
        suggestion: `中文年份「${cnYear[0]}」依据 GB/T 15835 建议与全书统一为阿拉伯数字（如 1991年）。`,
      })
    }

    const cnNum = p.match(/[一二三四五六七八九十百千万]{2,}(?:米|公里|平方公里|年)/)
    if (cnNum && !cnYear && items.length < 4) {
      const start = Math.max(0, (cnNum.index ?? 0) - 6)
      items.push({
        location: loc,
        type: '事实疑点',
        quote: p.slice(start, start + 24),
        suggestion: `涉及具体量化数据「${cnNum[0]}」，建议核对档案/公开资料并统一为阿拉伯数字格式。`,
      })
    }

    const subjective = p.match(/票价不菲|滋滋作响|蔚为大观|十分精彩|非常好看|全国首创|最好|唯一/)
    if (subjective && items.length < 4) {
      const start = Math.max(0, (subjective.index ?? 0) - 6)
      const isRisk = ['票价不菲', '全国首创', '最好', '唯一'].includes(subjective[0])
      items.push({
        location: loc,
        type: isRisk ? '导向风险' : '字词标点',
        quote: p.slice(start, start + 22),
        suggestion: `「${subjective[0]}」带有主观评价或绝对化倾向，建议改为更客观克制的出版书面表述。`,
      })
    }
  })

  if (items.length === 0 && paragraphs[0]) {
    items.push({
      location: '第1段',
      type: '体例格式',
      quote: paragraphs[0].slice(0, Math.min(24, paragraphs[0].length)),
      suggestion: '本章未检出基础数字体例异常；配置大模型密钥后将启用三审三校全维度深度核验。',
    })
  }

  return { items, provider: 'fallback' }
}

/* ── 4. 装帧艺术总监（两段式生图 Prompt 提炼） ───────────────── */

export interface CoverArtDirectionResult {
  prompts: Record<string, string>
  names?: Record<string, string>
  descs?: Record<string, string>
}

export async function directCoverArtPrompts(input: {
  workTitle: string
  template: string
  theme: string
  chapterSummaries: string[]
}): Promise<CoverArtDirectionResult | null> {
  if (!config.llm.apiKey) return null
  try {
    const raw = await callLlmComplete(buildCoverArtDirectorPrompts(input), {
      temperature: 0.7,
      maxTokens: 1200,
      jsonMode: true,
    })
    const match = raw.match(/\{[\s\S]*\}/)
    const parsed = JSON.parse(match ? match[0] : raw) as {
      prompts?: Record<string, string>
      names?: Record<string, string>
      descs?: Record<string, string>
    }
    if (parsed.prompts?.v1 && parsed.prompts?.v2 && parsed.prompts?.v3) {
      return {
        prompts: parsed.prompts,
        names: parsed.names,
        descs: parsed.descs,
      }
    }
  } catch (err) {
    console.warn('[art-director] Cover prompt refinement skipped:', (err as Error).message)
  }
  return null
}

export async function directIllustrationArtPrompt(input: {
  workTitle: string
  template: string
  chapterNo: string
  chapterTitle: string
  intro: string
  excerpt: string
}): Promise<string | null> {
  if (!config.llm.apiKey) return null
  try {
    const prompt = await callLlmComplete(buildIllustrationArtDirectorPrompts(input), {
      temperature: 0.65,
      maxTokens: 320,
    })
    return prompt.replace(/^["'`]+|["'`]+$/g, '').trim() || null
  } catch (err) {
    console.warn('[art-director] Illustration prompt refinement skipped:', (err as Error).message)
    return null
  }
}

/* ── 5. 将流式生成的出版大纲解析为真实结构化章节 ──────────────── */

export interface ParsedOutlineResult {
  suggestedTitle: string | null
  editorialSummary: string
  editorialSuggestions: string[]
  chapters: Array<{
    no: string
    title: string
    intro: string
    plannedSections: string[]
  }>
}

export async function parseOutlineToStructure(
  outlineText: string,
  fallbackTitle: string
): Promise<ParsedOutlineResult> {
  const lines = outlineText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())

  let suggestedTitle: string | null = null
  for (const line of lines.slice(0, 5)) {
    const m = line.match(/《([^》]{2,32})》/)
    if (m) {
      suggestedTitle = m[1].trim()
      break
    }
  }

  let editorialSummary = ''
  const editorialSuggestions: string[] = []
  const parsedChapters: ParsedOutlineResult['chapters'] = []

  let current: ParsedOutlineResult['chapters'][number] | null = null
  let inSuggestions = false

  for (const rawLine of lines) {
    const line = rawLine.replace(/^[#*\s]+/, '').replace(/\*\*/g, '').trim()
    if (!line) continue

    if (/^【?策划主线】?[：:]?/.test(line)) {
      editorialSummary = line.replace(/^【?策划主线】?[：:]?\s*/, '').trim()
      inSuggestions = false
      continue
    }

    if (/^【?总编编排建议】?[：:]?/.test(line) || /^【?编排建议】?[：:]?/.test(line)) {
      inSuggestions = true
      current = null
      const rest = line.replace(/^【?(?:总编)?编排建议】?[：:]?\s*/, '').trim()
      if (rest) editorialSuggestions.push(rest)
      continue
    }

    if (inSuggestions) {
      const cleaned = line.replace(/^[\d一二三四五]+[.、)）\s]+/, '').replace(/^[·•\-]\s*/, '').trim()
      if (cleaned && !cleaned.startsWith('（提示')) {
        editorialSuggestions.push(cleaned)
      }
      continue
    }

    const chMatch = line.match(/^(第[一二三四五六七八九十\d]+章)[\s·:：—-]+(.+)$/)
    if (chMatch) {
      if (current) parsedChapters.push(current)
      current = {
        no: chMatch[1].trim(),
        title: chMatch[2].replace(/[：:]+$/, '').trim(),
        intro: '',
        plannedSections: [],
      }
      continue
    }

    if (/^(?:后记|尾声)/.test(line)) {
      if (current) {
        parsedChapters.push(current)
        current = null
      }
      continue
    }

    if (current) {
      if (/^(?:本章)?导读[：:]/.test(line)) {
        current.intro = line.replace(/^(?:本章)?导读[：:]\s*/, '').trim()
      } else if (/^(?:[·•\-]|\d+\.\d+\s+)/.test(line)) {
        const sec = line.replace(/^(?:[·•\-]\s*|\d+\.\d+\s+)/, '').trim()
        if (sec) current.plannedSections.push(sec)
      }
    }
  }
  if (current) parsedChapters.push(current)

  if (parsedChapters.length >= 2) {
    return {
      suggestedTitle,
      editorialSummary:
        editorialSummary || `已围绕《${suggestedTitle || fallbackTitle}》完成 ${parsedChapters.length} 章出版结构编排。`,
      editorialSuggestions: editorialSuggestions.slice(0, 4),
      chapters: parsedChapters.slice(0, 8),
    }
  }

  // 若正则未能稳定提取（例如作者粘贴了非标准大纲），使用 DeepSeek 结构化提取兜底
  if (config.llm.apiKey) {
    try {
      const raw = await callLlmComplete(
        [
          {
            role: 'system',
            content:
              '从提供的中文图书大纲中提取结构化 JSON：{"suggestedTitle":"书名","editorialSummary":"2句策划主线","editorialSuggestions":["建议1","建议2"],"chapters":[{"no":"第一章","title":"章名","intro":"导读","plannedSections":["篇目1","篇目2"]}]}。仅输出合法 JSON。',
          },
          { role: 'user', content: outlineText.slice(0, 4000) },
        ],
        { temperature: 0.1, maxTokens: 1600, jsonMode: true }
      )
      const m = raw.match(/\{[\s\S]*\}/)
      const data = JSON.parse(m ? m[0] : raw) as Partial<ParsedOutlineResult>
      if (Array.isArray(data.chapters) && data.chapters.length) {
        return {
          suggestedTitle: data.suggestedTitle || suggestedTitle,
          editorialSummary: data.editorialSummary || editorialSummary,
          editorialSuggestions: Array.isArray(data.editorialSuggestions) ? data.editorialSuggestions.slice(0, 4) : [],
          chapters: data.chapters.slice(0, 8).map((c, idx) => ({
            no: c.no || `第${idx + 1}章`,
            title: c.title || `章节 ${idx + 1}`,
            intro: c.intro || '',
            plannedSections: Array.isArray(c.plannedSections) ? c.plannedSections : [],
          })),
        }
      }
    } catch {
      // ignore fallback parse error
    }
  }

  return {
    suggestedTitle,
    editorialSummary,
    editorialSuggestions,
    chapters: parsedChapters,
  }
}
