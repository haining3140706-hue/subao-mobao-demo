import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
export const SERVER_ROOT = path.resolve(__dirname, '..')
export const PROJECT_ROOT = path.resolve(SERVER_ROOT, '..')

// 加载项目根目录与 server 目录的 .env（若存在）
dotenv.config({ path: path.join(PROJECT_ROOT, '.env') })
dotenv.config({ path: path.join(SERVER_ROOT, '.env'), override: true })

const dataDir = path.resolve(process.env.DATA_DIR || path.join(SERVER_ROOT, 'data'))
fs.mkdirSync(dataDir, { recursive: true })

const uploadsDir = path.join(dataDir, 'uploads')
fs.mkdirSync(uploadsDir, { recursive: true })

const pgDataDir = path.join(dataDir, 'pgdata')

function resolveSessionSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET
  }
  const secretFile = path.join(dataDir, '.session_secret')
  if (fs.existsSync(secretFile)) {
    return fs.readFileSync(secretFile, 'utf8').trim()
  }
  const generated = crypto.randomBytes(32).toString('hex')
  fs.writeFileSync(secretFile, generated, 'utf8')
  return generated
}

export type ImageProvider = 'dashscope' | 'openai'
export type TtsProvider = 'edge' | 'dashscope' | 'openai'

export const config = {
  port: Number(process.env.PORT || 3001),
  host: process.env.HOST || '0.0.0.0',
  databaseUrl: (process.env.DATABASE_URL || '').trim(),
  dataDir,
  uploadsDir,
  pgDataDir,
  distDir: path.resolve(process.env.DIST_DIR || path.join(PROJECT_ROOT, 'dist')),
  publicDir: path.resolve(PROJECT_ROOT, 'public'),
  sessionSecret: resolveSessionSecret(),
  cookieSecure: process.env.COOKIE_SECURE === 'true',

  llm: {
    apiKey: (process.env.LLM_API_KEY || process.env.DEEPSEEK_API_KEY || '').trim(),
    baseUrl: (process.env.LLM_BASE_URL || 'https://api.deepseek.com').replace(/\/+$/, ''),
    model: (process.env.LLM_MODEL || 'deepseek-chat').trim(),
  },

  image: {
    provider: ((process.env.IMAGE_PROVIDER || 'dashscope').trim().toLowerCase() === 'openai'
      ? 'openai'
      : 'dashscope') as ImageProvider,
    apiKey: (process.env.IMAGE_API_KEY || process.env.DASHSCOPE_API_KEY || '').trim(),
    baseUrl: (process.env.IMAGE_BASE_URL || '').replace(/\/+$/, ''),
    model: (process.env.IMAGE_MODEL || '').trim(),
  },

  tts: {
    provider: (['edge', 'dashscope', 'openai'].includes((process.env.TTS_PROVIDER || 'edge').trim().toLowerCase())
      ? (process.env.TTS_PROVIDER || 'edge').trim().toLowerCase()
      : 'edge') as TtsProvider,
    apiKey: (process.env.TTS_API_KEY || process.env.DASHSCOPE_API_KEY || '').trim(),
    baseUrl: (process.env.TTS_BASE_URL || '').replace(/\/+$/, ''),
    model: (process.env.TTS_MODEL || '').trim(),
  },
}

export function getCapabilities() {
  return {
    database: config.databaseUrl ? 'postgresql' : 'pglite',
    llm: Boolean(config.llm.apiKey),
    llmModel: config.llm.model,
    image: Boolean(config.image.apiKey),
    imageProvider: config.image.provider,
    tts: config.tts.provider === 'edge' || Boolean(config.tts.apiKey),
    ttsProvider: config.tts.provider,
  }
}
