import { eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { getCapabilities } from '../config.js'
import { getDb } from '../db/index.js'
import { users } from '../db/schema.js'
import { genId, seedDemoWorkForUser } from '../db/seed.js'
import {
  clearSessionCookie,
  getOrCreateSessionUser,
  getSessionUser,
  hashPassword,
  setSessionCookie,
  verifyPassword,
} from '../services/auth.js'

const authRoutes = new Hono()

authRoutes.get('/me', async (c) => {
  const user = await getOrCreateSessionUser(c)
  return c.json({
    user,
    capabilities: getCapabilities(),
  })
})

authRoutes.post('/register', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    email?: string
    password?: string
    displayName?: string
  }
  const email = (body.email || '').trim().toLowerCase()
  const password = (body.password || '').trim()
  const displayName = (body.displayName || '').trim() || email.split('@')[0] || '作者'

  if (!email || !email.includes('@')) {
    return c.json({ error: '请输入有效的邮箱地址' }, 400)
  }
  if (password.length < 6) {
    return c.json({ error: '密码至少需要 6 位字符' }, 400)
  }

  const db = getDb()
  const [dup] = await db.select().from(users).where(eq(users.email, email)).limit(1)
  if (dup) {
    return c.json({ error: '该邮箱已注册，请直接登录' }, 409)
  }

  const current = await getSessionUser(c)
  const passwordHash = hashPassword(password)

  if (current && current.isGuest) {
    // 将当前访客工作区无缝升级为正式账号，保留全部已创建的草稿和素材
    await db
      .update(users)
      .set({ email, passwordHash, displayName, isGuest: false })
      .where(eq(users.id, current.id))
    setSessionCookie(c, current.id)
    return c.json({
      user: { id: current.id, email, displayName, isGuest: false },
    })
  }

  const userId = genId('usr')
  await db.insert(users).values({
    id: userId,
    email,
    passwordHash,
    displayName,
    isGuest: false,
  })
  await seedDemoWorkForUser(userId)
  setSessionCookie(c, userId)
  return c.json({
    user: { id: userId, email, displayName, isGuest: false },
  })
})

authRoutes.post('/login', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    email?: string
    password?: string
  }
  const email = (body.email || '').trim().toLowerCase()
  const password = (body.password || '').trim()

  if (!email || !password) {
    return c.json({ error: '请输入邮箱和密码' }, 400)
  }

  const db = getDb()
  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1)
  if (!user || !user.passwordHash || !verifyPassword(password, user.passwordHash)) {
    return c.json({ error: '邮箱或密码不正确' }, 401)
  }

  setSessionCookie(c, user.id)
  return c.json({
    user: {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      isGuest: false,
    },
  })
})

authRoutes.post('/logout', async (c) => {
  clearSessionCookie(c)
  return c.json({ ok: true })
})

export default authRoutes
