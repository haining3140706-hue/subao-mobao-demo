import fs from 'node:fs'
import path from 'node:path'
import { Readable } from 'node:stream'
import { serve } from '@hono/node-server'
import { Hono } from 'hono'
import { config, getCapabilities } from './config.js'
import { closeDatabase, initDatabase } from './db/index.js'
import { runMigrations } from './db/migrate.js'
import authRoutes from './routes/auth.js'
import publicRoutes from './routes/public.js'
import worksRoutes from './routes/works.js'
import { resolveUploadPath } from './services/storage.js'

const MIME_MAP: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.txt': 'text/plain; charset=utf-8',
}

function serveFileWithRange(filePath: string, rangeHeader?: string): Response {
  const stat = fs.statSync(filePath)
  const ext = path.extname(filePath).toLowerCase()
  const contentType = MIME_MAP[ext] || 'application/octet-stream'

  if (rangeHeader && rangeHeader.startsWith('bytes=')) {
    const [startStr, endStr] = rangeHeader.replace('bytes=', '').split('-')
    const start = Math.max(0, Number(startStr) || 0)
    const end = endStr ? Math.min(stat.size - 1, Number(endStr)) : stat.size - 1
    if (start <= end && start < stat.size) {
      const stream = fs.createReadStream(filePath, { start, end })
      return new Response(Readable.toWeb(stream) as ReadableStream, {
        status: 206,
        headers: {
          'Content-Type': contentType,
          'Accept-Ranges': 'bytes',
          'Content-Range': `bytes ${start}-${end}/${stat.size}`,
          'Content-Length': String(end - start + 1),
        },
      })
    }
  }

  const stream = fs.createReadStream(filePath)
  return new Response(Readable.toWeb(stream) as ReadableStream, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Accept-Ranges': 'bytes',
      'Content-Length': String(stat.size),
      'Cache-Control':
        ext === '.html'
          ? 'no-cache'
          : filePath.includes(`${path.sep}uploads${path.sep}`)
            ? 'public, max-age=31536000, immutable'
            : 'public, max-age=3600',
    },
  })
}

const app = new Hono()

app.get('/api/health', (c) =>
  c.json({
    ok: true,
    service: 'subao-mobao-server',
    capabilities: getCapabilities(),
  })
)

app.route('/api/auth', authRoutes)
app.route('/api/works', worksRoutes)
app.route('/api/public', publicRoutes)

// 安全托管上传与生成的媒体文件（支持音频 Range 拖动播放）
app.get('/uploads/*', (c) => {
  const rel = c.req.path.replace(/^\/uploads\//, '')
  const filePath = resolveUploadPath(rel)
  if (!filePath || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    return c.notFound()
  }
  return serveFileWithRange(filePath, c.req.header('range'))
})

// 生产环境托管构建后的前端静态文件（dist/）
app.get('*', (c) => {
  if (c.req.path.startsWith('/api/')) return c.json({ error: 'Not Found' }, 404)
  if (!fs.existsSync(config.distDir)) {
    return c.text('Frontend dist/ not built yet. Run `npm run build` in project root.', 404)
  }

  const reqPath = c.req.path === '/' ? '/index.html' : c.req.path
  const resolved = path.resolve(config.distDir, reqPath.replace(/^\/+/, ''))
  if (resolved.startsWith(config.distDir) && fs.existsSync(resolved) && !fs.statSync(resolved).isDirectory()) {
    return serveFileWithRange(resolved, c.req.header('range'))
  }

  const fallbackIndex = path.join(config.distDir, 'index.html')
  if (fs.existsSync(fallbackIndex)) {
    return serveFileWithRange(fallbackIndex)
  }
  return c.notFound()
})

async function main() {
  await initDatabase()
  await runMigrations()

  const server = serve(
    {
      fetch: app.fetch,
      hostname: config.host,
      port: config.port,
    },
    (info) => {
      const caps = getCapabilities()
      console.log(`[subao-mobao] Server running at http://${info.address}:${info.port}`)
      console.log(
        `[subao-mobao] DB=${caps.database} | LLM=${caps.llm ? caps.llmModel : 'fallback'} | Image=${caps.image ? caps.imageProvider : 'fallback'} | TTS=${caps.ttsProvider}`
      )
    }
  )

  const shutdown = async () => {
    console.log('[subao-mobao] Shutting down...')
    server.close()
    await closeDatabase()
    process.exit(0)
  }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}

main().catch((err) => {
  console.error('[subao-mobao] Fatal startup error:', err)
  process.exit(1)
})
