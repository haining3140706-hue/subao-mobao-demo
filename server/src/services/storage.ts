import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { config } from '../config.js'

function sanitizeSegment(seg: string): string {
  return seg.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^\.+/, '_')
}

export interface StoredFile {
  relativePath: string
  publicUrl: string
  absolutePath: string
}

export async function saveUploadedBuffer(
  workId: string,
  kind: 'materials' | 'covers' | 'illustrations' | 'audio',
  ext: string,
  buffer: Buffer
): Promise<StoredFile> {
  const safeWork = sanitizeSegment(workId)
  const safeExt = ext.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'bin'
  const filename = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${safeExt}`
  const relativePath = path.posix.join(safeWork, kind, filename)
  const absolutePath = path.resolve(config.uploadsDir, safeWork, kind, filename)

  if (!absolutePath.startsWith(config.uploadsDir)) {
    throw new Error('Invalid storage path')
  }

  await fs.mkdir(path.dirname(absolutePath), { recursive: true })
  await fs.writeFile(absolutePath, buffer)

  return {
    relativePath,
    publicUrl: `/uploads/${relativePath}`,
    absolutePath,
  }
}

export function resolveUploadPath(relativeOrUrl: string): string | null {
  const clean = relativeOrUrl.replace(/^\/?uploads\//, '').replace(/\\/g, '/')
  const full = path.resolve(config.uploadsDir, clean)
  if (!full.startsWith(config.uploadsDir)) return null
  return full
}

export async function readUploadedBuffer(relativeOrUrl: string): Promise<Buffer | null> {
  const full = resolveUploadPath(relativeOrUrl)
  if (!full) return null
  try {
    return await fs.readFile(full)
  } catch {
    return null
  }
}
