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
  opts?: { temperature?: number; maxTokens?: number; jsonMode?: boolean; signal?: AbortSignal }
): Promise<string> {
  if (!config.llm.apiKey) {
    throw new Error('LLM_NOT_CONFIGURED')
  }

  const body: Record<string, unknown> = {
    model: config.llm.model,
    messages,
    temperature: opts?.temperature ?? 0.65,
    max_tokens: opts?.maxTokens ?? 2600,
    stream: false,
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
    throw new Error(`DeepSeek API 请求失败 (${res.status}): ${errText.slice(0, 200)}`)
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
  opts?: { temperature?: number; maxTokens?: number; signal?: AbortSignal }
): Promise<string> {
  if (!config.llm.apiKey) {
    throw new Error('LLM_NOT_CONFIGURED')
  }

  const res = await fetch(chatEndpoint(), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.llm.apiKey}`,
    },
    body: JSON.stringify({
      model: config.llm.model,
      messages,
      temperature: opts?.temperature ?? 0.65,
      max_tokens: opts?.maxTokens ?? 2800,
      stream: true,
    }),
    signal: opts?.signal,
  })

  if (!res.ok || !res.body) {
    const errText = await res.text().catch(() => '')
    throw new Error(`DeepSeek 流式请求失败 (${res.status}): ${errText.slice(0, 200)}`)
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

  const sampleTitles = input.materials.map((m) => m.title).slice(0, 6)
  const fallback = [
    `《${input.workTitle}》全书出版策划大纲\n\n`,
    `【策划主线】以「${input.direction}」为叙事主轴，按 ${input.template} 出版体例编排，遵循真实素材优先与时间递进原则，兼顾文献价值与大众阅读节奏。\n\n`,
    `前言建议：缘起与编选说明\n`,
    `——说明稿件时间跨度、素材取舍口径与修订体例。\n\n`,
    `第一章  缘起与现场\n`,
    `· ${sampleTitles[0] || '最初的记忆与现场（建议补写）'}\n`,
    `· ${sampleTitles[1] || '时代背景与出发之地（建议补写）'}\n`,
    `本章导读：从《${input.workTitle}》的起点落笔，交代人物与时代相遇的最初现场，为全书定下平实克制的叙事基调。\n\n`,
    `第二章  人物与风骨\n`,
    `· ${sampleTitles[2] || '亲历者口述与细节特写（建议补写）'}\n`,
    `· ${sampleTitles[3] || '匠心与坚守的故事（建议补写）'}\n`,
    `本章导读：聚焦关键亲历者与手艺人的具体行止，以人物原声和日常切片见时代精神。\n\n`,
    `第三章  变迁与年轮\n`,
    `· ${sampleTitles[4] || '关键转折年份的记录（建议补写）'}\n`,
    `· 新旧交替中的观察（建议补写）\n`,
    `本章导读：沿时间轴梳理重要节点，呈现个人命运与城市/行业变迁之间的呼应。\n\n`,
    `第四章  烟火与日常\n`,
    `· ${sampleTitles[5] || '日常切片与地方风味（建议补写）'}\n`,
    `· 细微处的人情冷暖（建议补写）\n`,
    `本章导读：落脚于市井烟火与生活细部，让全书在宏观纵深之外保有可触可感的温度。\n\n`,
    `第五章  回望与新声\n`,
    `· 当下回访与时代新篇（建议补写）\n`,
    `本章导读：以当下视角回望过往，收束全书主旨，为后来读者留下清醒而诚恳的注脚。\n\n`,
    `后记建议：写给后来者\n`,
    `【总编编排建议】\n`,
    `1. 当前服务器尚未配置 LLM_API_KEY，以上为出版结构样板；在 .env 填入 DeepSeek API Key 后将结合每篇素材的年份、字数与标签生成定制策划案。\n`,
    `2. 建议核对各章篇目字数是否均衡，并对年代相近的重复稿件做取舍留痕。\n`,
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
    const html = `<h2>${input.chapterTitle}</h2><blockquote>章节导读：${input.chapterIntro || '围绕本章主题展开现场记录与人物叙事。'}</blockquote><h3>一、缘起与现场</h3><p>围绕《${input.workTitle}》的脉络展开，「${input.chapterTitle}」以第一手观察与时间线索串联起记忆中的关键场景。【待作者补充：此处可填入具体年份、地点与亲历者原话】</p><p>（此为未配置 DeepSeek API Key 时的本地样板；在 .env 填写 LLM_API_KEY 后将启用出版级编纂模型。）</p>`
    return {
      text: html.replace(/<[^>]+>/g, ''),
      html,
      provider: 'fallback',
      notice: '未配置 LLM_API_KEY，已使用本地样板生成（配置 DeepSeek Key 后启用真实出版编纂模型）',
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
    notice: '未配置 LLM_API_KEY，当前为本地演示改写；配置 DeepSeek Key 后自动生效',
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
      suggestion: '本章未检出基础数字体例异常；配置 DeepSeek API Key 后将启用三审三校全维度深度核验。',
    })
  }

  return { items, provider: 'fallback' }
}

/* ── 4. 装帧艺术总监（两段式生图 Prompt 提炼） ───────────────── */

export async function directCoverArtPrompts(input: {
  workTitle: string
  template: string
  theme: string
  chapterSummaries: string[]
}): Promise<Record<string, string> | null> {
  if (!config.llm.apiKey) return null
  try {
    const raw = await callLlmComplete(buildCoverArtDirectorPrompts(input), {
      temperature: 0.7,
      maxTokens: 900,
      jsonMode: true,
    })
    const match = raw.match(/\{[\s\S]*\}/)
    const parsed = JSON.parse(match ? match[0] : raw) as { prompts?: Record<string, string> }
    if (parsed.prompts?.v1 && parsed.prompts?.v2 && parsed.prompts?.v3) {
      return parsed.prompts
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
