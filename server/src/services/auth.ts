import crypto from 'node:crypto'
import { eq } from 'drizzle-orm'
import type { Context } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { config } from '../config.js'
import { getDb } from '../db/index.js'
import { users } from '../db/schema.js'
import { genId, seedDemoWorkForUser } from '../db/seed.js'

const COOKIE_NAME = 'subao_session'
const COOKIE_MAX_AGE = 60 * 60 * 24 * 30 // 30 days

export interface SessionUser {
  id: string
  email: string | null
  displayName: string
  isGuest: boolean
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex')
  const derived = crypto.scryptSync(password, salt, 64).toString('hex')
  return `${salt}:${derived}`
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(':')
  if (!salt || !hash) return false
  const derived = crypto.scryptSync(password, salt, 64)
  const expected = Buffer.from(hash, 'hex')
  if (derived.length !== expected.length) return false
  return crypto.timingSafeEqual(derived, expected)
}

function signUserId(userId: string): string {
  const sig = crypto
    .createHmac('sha256', config.sessionSecret)
    .update(userId)
    .digest('base64url')
  return `${userId}.${sig}`
}

function verifyToken(token: string | undefined): string | null {
  if (!token) return null
  const idx = token.lastIndexOf('.')
  if (idx <= 0) return null
  const userId = token.slice(0, idx)
  const sig = token.slice(idx + 1)
  const expected = crypto
    .createHmac('sha256', config.sessionSecret)
    .update(userId)
    .digest('base64url')
  if (sig.length !== expected.length) return null
  const ok = crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))
  return ok ? userId : null
}

export function setSessionCookie(c: Context, userId: string): void {
  setCookie(c, COOKIE_NAME, signUserId(userId), {
    httpOnly: true,
    sameSite: 'Lax',
    secure: config.cookieSecure,
    path: '/',
    maxAge: COOKIE_MAX_AGE,
  })
}

export function clearSessionCookie(c: Context): void {
  deleteCookie(c, COOKIE_NAME, { path: '/' })
}

export async function getSessionUser(c: Context): Promise<SessionUser | null> {
  const token = getCookie(c, COOKIE_NAME)
  const userId = verifyToken(token)
  if (!userId) return null

  const db = getDb()
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1)
  if (!user) return null
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    isGuest: user.isGuest,
  }
}

/** 若无有效会话，自动创建一个持久化的访客工作区并预置示范作品，做到「点开即用、刷新不丢」 */
export async function getOrCreateSessionUser(c: Context): Promise<SessionUser> {
  const existing = await getSessionUser(c)
  if (existing) return existing

  const db = getDb()
  const userId = genId('usr')
  await db.insert(users).values({
    id: userId,
    email: null,
    passwordHash: null,
    displayName: '访客作者',
    isGuest: true,
  })
  await seedDemoWorkForUser(userId)
  setSessionCookie(c, userId)
  return {
    id: userId,
    email: null,
    displayName: '访客作者',
    isGuest: true,
  }
}
