import { config } from '../config.js'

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
    temperature: opts?.temperature ?? 0.7,
    max_tokens: opts?.maxTokens ?? 2400,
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
      temperature: opts?.temperature ?? 0.7,
      max_tokens: opts?.maxTokens ?? 2500,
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
  materialTitles: string[]
}

export async function generateOutlineStream(
  input: OutlineStreamInput,
  onChunk: (delta: string) => Promise<void> | void,
  signal?: AbortSignal
): Promise<{ text: string; provider: 'deepseek' | 'fallback' }> {
  if (config.llm.apiKey) {
    const matList = input.materialTitles.length
      ? input.materialTitles.map((t, i) => `${i + 1}. ${t}`).join('\n')
      : '（暂无已上传素材，请基于主题构建完整五章目录）'

    const messages: ChatMessage[] = [
      {
        role: 'system',
        content:
          '你是资深中文出版策划编辑，擅长策划新闻作品集、个人回忆录、企业文化志与地方风物志。请输出结构清晰、出版质感强的全书大纲，固定规划 5 个核心章节，每章用「第X章 标题」开头，附 1-2 句章节导读及 2-3 条建议篇目。纯文本/Markdown 格式，不要输出客套话。',
      },
      {
        role: 'user',
        content: `书名：《${input.workTitle}》
体裁模板：${input.template}
写作方式：${input.mode}
策划方向：${input.direction}
补充要求：${input.prompt || '无'}
现有素材篇目：
${matList}

请为本书生成完整的五章出版大纲。`,
      },
    ]

    const text = await streamLlmChat(messages, onChunk, { temperature: 0.7, signal })
    return { text, provider: 'deepseek' }
  }

  // 未配置 LLM_API_KEY 时的本地可体验回退（仍按真实书名与素材流式输出）
  const sampleTitles = input.materialTitles.slice(0, 6)
  const fallback = [
    `《${input.workTitle}》全书大纲（${input.direction} · ${input.template}）\n\n`,
    `第一章 缘起与序幕\n`,
    `导读：从《${input.workTitle}》的起点写起，交代时代背景与写作初衷。\n`,
    `· ${sampleTitles[0] || '最初的记忆与现场'}\n`,
    `· ${sampleTitles[1] || '时代背景与出发之地'}\n\n`,
    `第二章 人物与风骨\n`,
    `导读：聚焦核心亲历者与关键人物，以细节见精神。\n`,
    `· ${sampleTitles[2] || '亲历者口述与细节特写'}\n`,
    `· ${sampleTitles[3] || '匠心与坚守的故事'}\n\n`,
    `第三章 变迁与年轮\n`,
    `导读：沿时间轴梳理重要节点，呈现个人与城市的同频共振。\n`,
    `· ${sampleTitles[4] || '关键转折年份的记录'}\n`,
    `· 新旧交替中的观察\n\n`,
    `第四章 烟火与日常\n`,
    `导读：落脚于生活细部、风物人情，让全书既有宏观纵深也有温度。\n`,
    `· ${sampleTitles[5] || '日常切片与地方风味'}\n`,
    `· 细微处的人情冷暖\n\n`,
    `第五章 回望与新声\n`,
    `导读：收束全书主旨，以当下视角回望过往，留下给未来读者的注脚。\n`,
    `· 当下回访与时代新篇\n`,
    `· 后记：写给后来者\n\n`,
    `（提示：当前服务器尚未配置 LLM_API_KEY，以上为本地结构化样板；在 .env 中填入 DeepSeek API Key 后即自动切换为实时大模型策划。）`,
  ]

  let full = ''
  for (const part of fallback) {
    if (signal?.aborted) break
    full += part
    await onChunk(part)
    await new Promise((r) => setTimeout(r, 90))
  }
  return { text: full, provider: 'fallback' }
}

/* ── 2. 编纂页 AI 改写 / 指令 / 初稿生成 ───────────────────── */

export interface ComposeAiInput {
  action: string
  workTitle: string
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
      const refs = input.materialExcerpts?.length
        ? input.materialExcerpts.map((m, i) => `【素材 ${i + 1}】\n${m.slice(0, 1200)}`).join('\n\n')
        : '（本章暂无关联原始素材，请围绕章节标题与导读直接撰写具有现场感与文学性的出版级正文初稿）'

      const content = await callLlmComplete(
        [
          {
            role: 'system',
            content:
              '你是中文图书出版总编与非虚构作家。请直接输出干净的 HTML 片段（仅使用 <h2>、<blockquote>、<h3>、<p> 标签，不要 markdown 代码块围栏），文字克制、有现场细节、适合纸书与数字出版。',
          },
          {
            role: 'user',
            content: `书名：《${input.workTitle}》
章节：${input.chapterTitle}
章节导读：${input.chapterIntro}
参考素材：
${refs}

请撰写本章 600~1000 字的正文初稿（包含 <h2> 标题、<blockquote> 章节导读、2 个 <h3> 小节和若干 <p> 段落）。`,
          },
        ],
        { temperature: 0.75, maxTokens: 2200 }
      )
      const cleaned = content.replace(/^```html\s*/i, '').replace(/```$/i, '').trim()
      return { text: cleaned.replace(/<[^>]+>/g, ''), html: cleaned, provider: 'deepseek' }
    }

    const actionPromptMap: Record<string, string> = {
      润色: '请对以下文字进行出版级文学润色，保留原意与事实，使语句更精炼、有节奏感与画面感。',
      扩写: '请基于以下文字进行自然扩写（约扩展至原文的 1.8 倍），补充环境、神态或时间细节，避免空洞抒情。',
      缩写: '请将以下文字精炼压缩至原长度的一半左右，保留核心事实与金句。',
      修改风格: '请将以下文字改写为温润克制的报刊特稿/非虚构出版风格。',
      修改口吻: '请调整以下文字的叙事口吻，使其更沉稳客观、适合面向大众读者出版。',
      要点提炼: '请提炼以下文字的 3 条核心要点，用简洁清晰的中文句式输出。',
      继续写: '请紧接前文语境与风格，自然续写 120~200 字，不要重复前文。',
      补充细节: '请为当前段落补充一段具象的环境或人物动作细节（约 100~150 字）。',
      生成章节导读: '请为本章写一段 60~100 字的出版级章节导读，提纲挈领、克制优美。',
      总结本段: '请用 1~2 句话总结前文核心内容，适合作为过渡段或编者按。',
    }

    const instruction = actionPromptMap[input.action] || input.customPrompt || `请按「${input.action}」的要求处理以下内容。`
    const sourceText = input.selectedText || input.surroundingText || input.chapterIntro || input.chapterTitle

    const text = await callLlmComplete(
      [
        {
          role: 'system',
          content: '你是专业中文出版编辑，只输出改写或续写后的正文纯文本，不要添加「好的」「以下是」等解释性前缀。',
        },
        {
          role: 'user',
          content: `书名：《${input.workTitle}》｜章节：${input.chapterTitle}\n要求：${instruction}\n\n原文/上下文：\n${sourceText.slice(0, 2200)}`,
        },
      ],
      { temperature: 0.7, maxTokens: 1200 }
    )
    return { text: text.trim(), provider: 'deepseek' }
  }

  // 无 LLM Key 的可用回退
  const src = (input.selectedText || input.surroundingText || input.chapterTitle).trim()
  if (isDraft) {
    const html = `<h2>${input.chapterTitle}</h2><blockquote>章节导读（AI 草拟）：${input.chapterIntro || '围绕本章主题展开现场记录与人物叙事。'}</blockquote><h3>缘起与现场</h3><p>围绕《${input.workTitle}》的脉络展开，「${input.chapterTitle}」以第一手观察与时间线索串联起记忆中的关键场景。天色微亮之际，街巷与人的故事在细节中次第浮现。</p><p>（此为未配置 DeepSeek API Key 时的本地示例初稿；在 .env 中填写 LLM_API_KEY 后将由 DeepSeek 结合您的真实素材实时撰写。）</p>`
    return {
      text: html.replace(/<[^>]+>/g, ''),
      html,
      provider: 'fallback',
      notice: '未配置 LLM_API_KEY，已使用本地样板生成（在 .env 配置 DeepSeek Key 后启用真实 AI）',
    }
  }

  let fallbackText = ''
  if (input.action === '要点提炼') {
    fallbackText = `核心要点：1）聚焦「${input.chapterTitle}」主题脉络；2）保留原文关键时间与场景细节；3）建议补充人物直接引语增强现场感。`
  } else if (input.action === '缩写') {
    fallbackText = src.length > 36 ? `${src.slice(0, Math.ceil(src.length * 0.6))}。` : src
  } else if (input.action === '扩写' || input.action === '继续写' || input.action === '补充细节') {
    fallbackText = `${src}${src.endsWith('。') ? '' : '。'}细微的光影与声响在字句之间缓缓展开，把那一刻的时代体温留在了纸页上。`
  } else if (input.action === '生成章节导读') {
    fallbackText = `本章围绕「${input.chapterTitle}」展开，以真实细节记录时代变迁与人物微光。`
  } else {
    fallbackText = `${src.replace(/非常|特别|十分/g, '')}（已按「${input.action}」优化语感）`
  }

  return {
    text: fallbackText,
    provider: 'fallback',
    notice: '未配置 LLM_API_KEY，当前为本地演示改写；配置 DeepSeek Key 后自动生效',
  }
}

/* ── 3. 智能审校（DeepSeek 结构化 JSON + 本地规则回退） ─────── */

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

export async function proofreadChapterText(input: {
  workTitle: string
  chapterLabel: string
  plainText: string
}): Promise<{ items: ProofreadIssue[]; provider: 'deepseek' | 'fallback' }> {
  const text = input.plainText.trim()
  if (!text) return { items: [], provider: config.llm.apiKey ? 'deepseek' : 'fallback' }

  if (config.llm.apiKey) {
    const raw = await callLlmComplete(
      [
        {
          role: 'system',
          content: `你是资深中文出版三审三校编辑。请审校提供的章节正文，严格输出 JSON 对象：
{"items":[{"location":"第X段","type":"字词标点|事实疑点|体例格式|表述一致性|导向风险","quote":"必须从原文逐字截取的连续片段(8~35字)","suggestion":"具体可执行的修改建议"}]}
要求：
1. 每章最多返回 4 条最有价值的批注；若无明显问题可返回空数组。
2. quote 必须是原文中真实存在的连续子串，便于正文高亮定位。
3. 重点检查错别字标点、数字/年份体例统一、事实核验提醒、主观评价或导向风险。`,
        },
        {
          role: 'user',
          content: `书名：《${input.workTitle}》\n章节：${input.chapterLabel}\n正文：\n${text.slice(0, 4500)}`,
        },
      ],
      { temperature: 0.2, maxTokens: 1400, jsonMode: true }
    )

    try {
      const jsonMatch = raw.match(/\{[\s\S]*\}/)
      const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : raw) as { items?: unknown[] }
      const list = Array.isArray(parsed.items) ? parsed.items : []
      const items: ProofreadIssue[] = list
        .map((it) => {
          const obj = it as Record<string, unknown>
          const rawType = String(obj.type || '字词标点') as ProofreadIssue['type']
          return {
            location: String(obj.location || '正文'),
            type: VALID_TYPES.has(rawType) ? rawType : '字词标点',
            quote: String(obj.quote || '').trim(),
            suggestion: String(obj.suggestion || '').trim(),
          }
        })
        .filter((x) => x.quote && x.suggestion)
        .slice(0, 5)
      return { items, provider: 'deepseek' }
    } catch {
      return { items: [], provider: 'deepseek' }
    }
  }

  // 无 API Key 时的真实规则审校（直接扫描实际正文，不编造假句子）
  const paragraphs = text.split(/\n+/).map((p) => p.trim()).filter(Boolean)
  const items: ProofreadIssue[] = []

  paragraphs.forEach((p, idx) => {
    if (items.length >= 3) return
    const loc = `第${idx + 1}段`

    const cnYear = p.match(/[一二三四五六七八九〇零]{4}年/)
    if (cnYear && items.length < 3) {
      const start = Math.max(0, (cnYear.index ?? 0) - 6)
      items.push({
        location: loc,
        type: '表述一致性',
        quote: p.slice(start, start + 22),
        suggestion: `中文年份「${cnYear[0]}」建议与全书其他章节统一为阿拉伯数字（如 1991年），符合出版物数字用法规范。`,
      })
    }

    const cnNum = p.match(/[一二三四五六七八九十百千万]{2,}(?:米|公里|平方公里|年)/)
    if (cnNum && !cnYear && items.length < 3) {
      const start = Math.max(0, (cnNum.index ?? 0) - 6)
      items.push({
        location: loc,
        type: '事实疑点',
        quote: p.slice(start, start + 24),
        suggestion: `涉及具体量化数据「${cnNum[0]}」，建议作者核对档案/公开资料并在全书统一阿拉伯数字格式。`,
      })
    }

    const subjective = p.match(/票价不菲|滋滋作响|蔚为大观|十分精彩|非常好看|最好|第一/)
    if (subjective && items.length < 3) {
      const start = Math.max(0, (subjective.index ?? 0) - 6)
      items.push({
        location: loc,
        type: subjective[0] === '票价不菲' || subjective[0] === '最好' ? '导向风险' : '字词标点',
        quote: p.slice(start, start + 22),
        suggestion: `「${subjective[0]}」带有较强口语或主观色彩，建议替换为更克制、客观的出版书面语。`,
      })
    }
  })

  if (items.length === 0 && paragraphs[0]) {
    items.push({
      location: '第1段',
      type: '体例格式',
      quote: paragraphs[0].slice(0, Math.min(24, paragraphs[0].length)),
      suggestion: '本章未检出基础标点与数字体例异常；配置 DeepSeek API Key 后可开启深度语义与事实核验审校。',
    })
  }

  return { items, provider: 'fallback' }
}
