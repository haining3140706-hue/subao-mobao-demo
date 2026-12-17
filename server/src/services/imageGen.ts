import sharp from 'sharp'
import { config } from '../config.js'
import { directCoverArtPrompts, directIllustrationArtPrompt } from './llm.js'
import { saveUploadedBuffer } from './storage.js'

export interface GeneratedCover {
  key: string
  name: string
  desc: string
  palette: string[]
  imageUrl: string
  isAi: boolean
}

const COVER_STYLES = [
  {
    key: 'v1',
    name: '素纸水墨',
    desc: '青灰淡墨，留白写意',
    palette: ['#2f3a3d', '#8fa6a0', '#e9e2d4'],
    promptStyle:
      '中国当代人文图书满幅封面底画，青灰与松烟淡墨宣纸写意肌理，晨雾中克制的远山、河岸与本土城市轮廓剪影，画面中上部大面积干净柔和的中深青灰留白便于竖排白色书名排版，博物馆级克制出版美学，画面中绝对无任何汉字、英文字母、印章文字、边框或水印，非立体书样机',
  },
  {
    key: 'v2',
    name: '朱印典藏',
    desc: '棉纸版画，朱砂点睛',
    palette: ['#a63d2a', '#d9c9a8', '#2b2620'],
    promptStyle:
      '中国非虚构纪实图书满幅封面底画，温润深亚麻褐与旧棉纸套色版画肌理，克制的一抹暗朱砂几何色块点缀，画面下方以细腻单色木刻线条呈现时代建筑与档案肌理，中上部留出安静均匀的低对比度空间便于竖排文字排版，画面中绝对无任何汉字、字母、数字、印章文字、边框或水印，非立体书样机',
  },
  {
    key: 'v3',
    name: '暮色人文',
    desc: '靛青暮色，暖灯映照',
    palette: ['#1f2a44', '#c8a165', '#ece5d8'],
    promptStyle:
      '中国文学画册级满幅封面底画，沉静深靛蓝黄昏暮色与细腻石版画颗粒质感，远景河道街景或窗棂间透出一缕克制的暖琥珀色灯火，画面上方夜空大面积通透安静留白便于竖排白色书名排版，杜绝塑料 3D 光泽与霓虹感，画面中绝对无任何汉字、字母、标牌文字、边框或水印',
  },
]

function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function renderEditorialCoverSvg(title: string, author: string, style: (typeof COVER_STYLES)[number]): Buffer {
  const [c1, c2, c3] = style.palette
  const safeTitle = escapeXml(title.slice(0, 14))
  const safeAuthor = escapeXml((author || '作者').slice(0, 12))
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="600" height="840" viewBox="0 0 600 840">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0.8" y2="1">
      <stop offset="0%" stop-color="${c1}" />
      <stop offset="100%" stop-color="${c2}" />
    </linearGradient>
  </defs>
  <rect width="600" height="840" fill="url(#bg)" />
  <rect x="34" y="34" width="532" height="772" fill="none" stroke="${c3}" stroke-opacity="0.32" stroke-width="1.5" />
  <rect x="46" y="46" width="508" height="748" fill="none" stroke="${c3}" stroke-opacity="0.16" stroke-width="1" />
  <circle cx="470" cy="180" r="95" fill="${c3}" fill-opacity="0.10" />
  <path d="M0 640 Q180 570 340 630 T600 605 L600 840 L0 840 Z" fill="#181614" fill-opacity="0.22" />
  <rect x="78" y="92" width="38" height="38" rx="4" fill="#A63D2A" />
  <text x="97" y="117" text-anchor="middle" fill="#F8F5EE" font-size="16" font-family="serif">墨</text>
  <text x="78" y="250" fill="${c3}" font-size="44" font-weight="600" font-family="Songti SC, SimSun, serif" letter-spacing="4">${safeTitle}</text>
  <line x1="78" y1="286" x2="210" y2="286" stroke="${c3}" stroke-opacity="0.5" stroke-width="1.5" />
  <text x="78" y="328" fill="${c3}" fill-opacity="0.85" font-size="20" font-family="sans-serif">${safeAuthor} 著</text>
  <text x="78" y="746" fill="${c3}" fill-opacity="0.72" font-size="15" font-family="sans-serif" letter-spacing="2">苏报墨宝 · ${escapeXml(style.name)}</text>
</svg>`
  return Buffer.from(svg, 'utf8')
}

function renderEditorialIllustrationSvg(chapterNo: string, chapterTitle: string): Buffer {
  const safeNo = escapeXml(chapterNo)
  const safeTitle = escapeXml(chapterTitle.slice(0, 14))
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="960" height="600" viewBox="0 0 960 600">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#f3ece0" />
      <stop offset="100%" stop-color="#dfd4be" />
    </linearGradient>
  </defs>
  <rect width="960" height="600" fill="url(#g)" />
  <rect x="28" y="28" width="904" height="544" fill="none" stroke="#8a7b63" stroke-opacity="0.3" />
  <circle cx="720" cy="180" r="110" fill="#a63d2a" fill-opacity="0.1" />
  <path d="M0 430 Q260 340 520 420 T960 390 L960 600 L0 600 Z" fill="#2f3a3d" fill-opacity="0.16" />
  <path d="M0 490 Q320 440 620 500 T960 470 L960 600 L0 600 Z" fill="#2f3a3d" fill-opacity="0.22" />
  <text x="76" y="130" fill="#a63d2a" font-size="20" font-family="serif" letter-spacing="4">${safeNo}</text>
  <text x="76" y="196" fill="#24201c" font-size="44" font-weight="600" font-family="Songti SC, SimSun, serif">${safeTitle}</text>
  <text x="76" y="532" fill="#6b5f48" font-size="16" font-family="sans-serif">苏报墨宝 · 章节语义配图预览（配置 IMAGE_API_KEY 后自动切换 AI 实景插画）</text>
</svg>`
  return Buffer.from(svg, 'utf8')
}

async function generateViaDashScope(prompt: string, size: string): Promise<{ buffer: Buffer; ext: string }> {
  const baseUrl = config.image.baseUrl || 'https://dashscope.aliyuncs.com'
  const model = config.image.model || 'wanx2.1-t2i-turbo'

  const createRes = await fetch(`${baseUrl}/api/v1/services/aigc/text2image/image-synthesis`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.image.apiKey}`,
      'X-DashScope-Async': 'enable',
    },
    body: JSON.stringify({
      model,
      input: {
        prompt,
        negative_prompt:
          'text, letters, Chinese characters, calligraphy, watermark, signature, logo, frame, border, blurry, distorted, oversaturated neon, cheap 3D render',
      },
      parameters: { size, n: 1 },
    }),
  })
  if (!createRes.ok) {
    throw new Error(`通义万相提交失败 (${createRes.status}): ${(await createRes.text()).slice(0, 180)}`)
  }
  const createData = (await createRes.json()) as { output?: { task_id?: string } }
  const taskId = createData.output?.task_id
  if (!taskId) throw new Error('通义万相未返回 task_id')

  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 1500))
    const pollRes = await fetch(`${baseUrl}/api/v1/tasks/${taskId}`, {
      headers: { Authorization: `Bearer ${config.image.apiKey}` },
    })
    if (!pollRes.ok) continue
    const pollData = (await pollRes.json()) as {
      output?: { task_status?: string; results?: Array<{ url?: string }>; message?: string }
    }
    const status = pollData.output?.task_status
    if (status === 'SUCCEEDED') {
      const url = pollData.output?.results?.[0]?.url
      if (!url) throw new Error('通义万相成功但未返回图片链接')
      const imgRes = await fetch(url)
      const arr = await imgRes.arrayBuffer()
      return { buffer: Buffer.from(arr), ext: 'png' }
    }
    if (status === 'FAILED' || status === 'CANCELED') {
      throw new Error(`通义万相生图失败: ${pollData.output?.message || status}`)
    }
  }
  throw new Error('通义万相生图超时')
}

async function generateViaOpenAiCompatible(prompt: string, size: string): Promise<{ buffer: Buffer; ext: string }> {
  const base = (config.image.baseUrl || 'https://api.siliconflow.cn/v1').replace(/\/+$/, '')
  const endpoint = base.endsWith('/images/generations') ? base : `${base}/images/generations`
  const primaryModel = config.image.model || 'Kwai-Kolors/Kolors'
  const isVolcArk = base.includes('volces.com') || primaryModel.startsWith('doubao-seedream')

  // 火山方舟豆包生图在 5-0-flash / 5-5 之间自动兜底，开通任意一款即刻生效
  const modelsToTry =
    isVolcArk && primaryModel === 'doubao-seedream-5-0-flash-260915'
      ? [primaryModel, 'doubao-seedream-5-5-261028']
      : [primaryModel]

  let lastErr = ''
  for (const model of modelsToTry) {
    const isPortrait = size.startsWith('768')
    const payload: Record<string, unknown> = isVolcArk
      ? {
          model,
          prompt,
          size: isPortrait ? '1664x2240' : '2240x1664',
          response_format: 'url',
          watermark: false,
        }
      : {
          model,
          prompt,
          image_size: size,
          size: size.replace('*', 'x'),
          n: 1,
        }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.image.apiKey}`,
      },
      body: JSON.stringify(payload),
    })

    if (!res.ok) {
      const errText = await res.text().catch(() => '')
      lastErr = `AI 生图请求失败 (${res.status}): ${errText.slice(0, 220)}`
      if (res.status === 404 && errText.includes('ModelNotOpen') && modelsToTry.length > 1) {
        continue
      }
      throw new Error(lastErr)
    }

    const data = (await res.json()) as {
      data?: Array<{ url?: string; b64_json?: string }>
      images?: Array<{ url?: string }>
    }
    const item = data.data?.[0] ?? data.images?.[0]
    if (item && 'b64_json' in item && typeof item.b64_json === 'string' && item.b64_json) {
      return { buffer: Buffer.from(item.b64_json, 'base64'), ext: 'png' }
    }
    if (item?.url) {
      const imgRes = await fetch(item.url)
      const arr = await imgRes.arrayBuffer()
      return { buffer: Buffer.from(arr), ext: 'png' }
    }
    throw new Error('生图接口未返回有效图片数据')
  }
  throw new Error(lastErr || 'AI 生图失败')
}

async function optimizeGeneratedImage(
  rawBuffer: Buffer,
  isPortrait: boolean
): Promise<{ buffer: Buffer; ext: string }> {
  try {
    const out = await sharp(rawBuffer)
      .resize(isPortrait ? 900 : 1120, isPortrait ? 1200 : 840, { fit: 'cover', withoutEnlargement: true })
      .jpeg({ quality: 84, mozjpeg: true })
      .toBuffer()
    return { buffer: out, ext: 'jpg' }
  } catch (err) {
    console.warn('[imageGen] sharp compression skipped, saving raw PNG:', (err as Error).message)
    return { buffer: rawBuffer, ext: 'png' }
  }
}

async function callImageProvider(prompt: string, size: string): Promise<{ buffer: Buffer; ext: string }> {
  const isPortrait = size.startsWith('768')
  const raw =
    config.image.provider === 'dashscope'
      ? await generateViaDashScope(prompt, size)
      : await generateViaOpenAiCompatible(prompt, size)
  return optimizeGeneratedImage(raw.buffer, isPortrait)
}

export async function generateWorkCovers(input: {
  workId: string
  workTitle: string
  author: string
  template?: string
  theme: string
  chapterSummaries?: string[]
}): Promise<{ covers: GeneratedCover[]; provider: string; notice?: string }> {
  const covers: GeneratedCover[] = []

  if (config.image.apiKey) {
    // 两段式中文装帧：先由装帧艺术总监结合地域与题材提炼 3 套专属中文画面 Prompt，再并发出图
    const directed = await directCoverArtPrompts({
      workTitle: input.workTitle,
      template: input.template || '新闻作品集',
      theme: input.theme,
      chapterSummaries: input.chapterSummaries ?? [],
    })

    const generated = await Promise.all(
      COVER_STYLES.map(async (style) => {
        const prompt =
          directed?.prompts?.[style.key] ||
          `${style.promptStyle}。本书意境紧扣《${input.workTitle}》（主题：${input.theme || '中国人文纪实'}），严禁错贴无关地域元素`
        const { buffer, ext } = await callImageProvider(prompt, '768*1024')
        const stored = await saveUploadedBuffer(input.workId, 'covers', ext, buffer)
        const customName = directed?.names?.[style.key]?.trim().slice(0, 8)
        const customDesc = directed?.descs?.[style.key]?.trim().slice(0, 20)
        return {
          key: style.key,
          name: customName || style.name,
          desc: customDesc || style.desc,
          palette: style.palette,
          imageUrl: stored.publicUrl,
          isAi: true,
        }
      })
    )
    covers.push(...generated)
    return { covers, provider: directed ? `${config.image.provider} + 中文装帧分镜策划` : config.image.provider }
  }

  for (const style of COVER_STYLES) {
    const svgBuf = renderEditorialCoverSvg(input.workTitle, input.author, style)
    const stored = await saveUploadedBuffer(input.workId, 'covers', 'svg', svgBuf)
    covers.push({
      key: style.key,
      name: style.name,
      desc: style.desc,
      palette: style.palette,
      imageUrl: stored.publicUrl,
      isAi: false,
    })
  }
  return {
    covers,
    provider: 'fallback',
    notice: '未配置 IMAGE_API_KEY，已生成版式预览封面（在 .env 配置通义万相或 OpenAI 兼容生图 Key 后自动切换真实 AI 封面）',
  }
}

export async function generateChapterIllustration(input: {
  workId: string
  workTitle: string
  template?: string
  chapterNo: string
  chapterTitle: string
  intro: string
  excerpt?: string
}): Promise<{ imageUrl: string; isAi: boolean; provider: string; notice?: string }> {
  if (config.image.apiKey) {
    const directed = await directIllustrationArtPrompt({
      workTitle: input.workTitle,
      template: input.template || '新闻作品集',
      chapterNo: input.chapterNo,
      chapterTitle: input.chapterTitle,
      intro: input.intro,
      excerpt: input.excerpt || input.intro,
    })

    const prompt =
      directed ||
      `中国当代人文出版物横版插画，细腻水彩与套色木刻版画肌理，温润旧棉纸底纹，克制低饱和档案色调，自然侧光与安静叙事构图，画面中绝对无任何汉字、可读招牌、边框或水印。画面紧扣《${input.workTitle}》${input.chapterNo}「${input.chapterTitle}」场景：${input.intro}`
    const { buffer, ext } = await callImageProvider(prompt, '1024*768')
    const stored = await saveUploadedBuffer(input.workId, 'illustrations', ext, buffer)
    return {
      imageUrl: stored.publicUrl,
      isAi: true,
      provider: directed ? `${config.image.provider} + 章节分镜提炼` : config.image.provider,
    }
  }

  const svgBuf = renderEditorialIllustrationSvg(input.chapterNo, input.chapterTitle)
  const stored = await saveUploadedBuffer(input.workId, 'illustrations', 'svg', svgBuf)
  return {
    imageUrl: stored.publicUrl,
    isAi: false,
    provider: 'fallback',
    notice: '未配置 IMAGE_API_KEY，已生成章节版式预览配图',
  }
}
