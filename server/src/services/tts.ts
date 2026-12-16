import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts'
import { config } from '../config.js'
import { saveUploadedBuffer } from './storage.js'

const EDGE_VOICE_MAP: Record<string, string> = {
  'warm-male': 'zh-CN-YunjianNeural',
  'gentle-female': 'zh-CN-XiaoxiaoNeural',
  'news-anchor': 'zh-CN-YunyangNeural',
}

const OPENAI_VOICE_MAP: Record<string, string> = {
  'warm-male': 'onyx',
  'gentle-female': 'nova',
  'news-anchor': 'alloy',
}

export function stripHtmlForSpeech(html: string): string {
  return html
    .replace(/<blockquote[^>]*>[\s\S]*?<\/blockquote>/gi, (m) => `${m.replace(/<[^>]+>/g, '')}。`)
    .replace(/<\/(h1|h2|h3|p|div|li)>/gi, '。\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim()
}

function formatDuration(seconds: number): string {
  const safe = Math.max(1, Math.round(seconds))
  const mm = String(Math.floor(safe / 60)).padStart(2, '0')
  const ss = String(safe % 60).padStart(2, '0')
  return `${mm}:${ss}`
}

async function synthViaEdgeTts(text: string, voicePreset: string): Promise<{ buffer: Buffer; duration: string }> {
  const voice = EDGE_VOICE_MAP[voicePreset] || EDGE_VOICE_MAP['warm-male']
  const tts = new MsEdgeTTS()
  await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3)

  const readable = tts.toStream(text)
  const chunks: Buffer[] = []

  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      try {
        tts.close()
      } catch {
        // ignore
      }
      reject(new Error('Edge TTS 合成超时'))
    }, 25000)

    readable.on('data', (chunk: Buffer | Uint8Array) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
    })
    readable.on('end', () => {
      clearTimeout(timer)
      resolve()
    })
    readable.on('error', (err) => {
      clearTimeout(timer)
      reject(err)
    })
  })

  try {
    tts.close()
  } catch {
    // ignore
  }

  const buffer = Buffer.concat(chunks)
  if (buffer.length < 256) {
    throw new Error('Edge TTS 返回音频为空')
  }
  // 48kbps = 6000 bytes/sec
  const seconds = buffer.length / 6000
  return { buffer, duration: formatDuration(seconds) }
}

async function synthViaOpenAiCompatible(text: string, voicePreset: string): Promise<{ buffer: Buffer; duration: string }> {
  const base = (config.tts.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '')
  const endpoint = base.endsWith('/audio/speech') ? base : `${base}/audio/speech`
  const model = config.tts.model || 'tts-1'
  const voice = OPENAI_VOICE_MAP[voicePreset] || 'alloy'

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.tts.apiKey}`,
    },
    body: JSON.stringify({
      model,
      voice,
      input: text,
      response_format: 'mp3',
    }),
  })
  if (!res.ok) {
    throw new Error(`TTS 接口请求失败 (${res.status}): ${(await res.text()).slice(0, 180)}`)
  }
  const buffer = Buffer.from(await res.arrayBuffer())
  const seconds = Math.max(2, Math.round((text.length / 240) * 60))
  return { buffer, duration: formatDuration(seconds) }
}

/** 构造一段极轻量的静音+柔和提示音 WAV（仅在完全离线无法连外网 TTS 时兜底，确保播放器不报错） */
function buildOfflineFallbackWav(seconds = 3): Buffer {
  const sampleRate = 16000
  const numSamples = sampleRate * seconds
  const dataSize = numSamples * 2
  const buf = Buffer.alloc(44 + dataSize)
  buf.write('RIFF', 0)
  buf.writeUInt32LE(36 + dataSize, 4)
  buf.write('WAVE', 8)
  buf.write('fmt ', 12)
  buf.writeUInt32LE(16, 16)
  buf.writeUInt16LE(1, 20)
  buf.writeUInt16LE(1, 22)
  buf.writeUInt32LE(sampleRate, 24)
  buf.writeUInt32LE(sampleRate * 2, 28)
  buf.writeUInt16LE(2, 32)
  buf.writeUInt16LE(16, 34)
  buf.write('data', 36)
  buf.writeUInt32LE(dataSize, 40)
  // 开头 0.4 秒柔和古琴泛音提示，随后平稳留白
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate
    const env = t < 0.5 ? Math.exp(-t * 5) * 0.12 : 0
    const sample = Math.round(Math.sin(2 * Math.PI * 392 * t) * env * 32767)
    buf.writeInt16LE(sample, 44 + i * 2)
  }
  return buf
}

export async function synthesizeChapterAudio(input: {
  workId: string
  chapterTitle: string
  contentHtml: string
  intro: string
  voicePreset: string
}): Promise<{ audioUrl: string; duration: string; provider: string; notice?: string }> {
  const rawText = stripHtmlForSpeech(input.contentHtml) || `${input.chapterTitle}。${input.intro}`
  // MVP 单章取前 2000 字，兼顾试听完整度与合成速度
  const speechText = rawText.slice(0, 2000)

  try {
    let result: { buffer: Buffer; duration: string }
    let providerName: string = config.tts.provider

    if (config.tts.provider === 'openai' && config.tts.apiKey) {
      result = await synthViaOpenAiCompatible(speechText, input.voicePreset)
    } else if (config.tts.provider === 'dashscope' && config.tts.apiKey) {
      // 阿里云百炼 OpenAI 兼容语音合成地址或自定义 TTS_BASE_URL
      result = await synthViaOpenAiCompatible(speechText, input.voicePreset)
    } else {
      providerName = 'edge'
      result = await synthViaEdgeTts(speechText, input.voicePreset)
    }

    const stored = await saveUploadedBuffer(input.workId, 'audio', 'mp3', result.buffer)
    return { audioUrl: stored.publicUrl, duration: result.duration, provider: providerName }
  } catch (err) {
    console.warn('[tts] Online synthesis failed, falling back to local WAV:', (err as Error).message)
    const estSeconds = Math.max(3, Math.min(8, Math.round(speechText.length / 80)))
    const wavBuf = buildOfflineFallbackWav(estSeconds)
    const stored = await saveUploadedBuffer(input.workId, 'audio', 'wav', wavBuf)
    return {
      audioUrl: stored.publicUrl,
      duration: formatDuration(estSeconds),
      provider: 'offline-fallback',
      notice: `在线语音合成暂时不可达（${(err as Error).message}），已生成本地试听占位音频`,
    }
  }
}
