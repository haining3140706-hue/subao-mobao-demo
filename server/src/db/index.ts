import fs from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { drizzle as drizzlePg, type NodePgDatabase } from 'drizzle-orm/node-postgres'
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite'
import pg from 'pg'
import { config } from '../config.js'
import * as schema from './schema.js'

export type Db = NodePgDatabase<typeof schema>

let dbInstance: Db | null = null
let pgPool: pg.Pool | null = null
let pgliteClient: PGlite | null = null

export async function initDatabase(): Promise<Db> {
  if (dbInstance) return dbInstance

  if (config.databaseUrl) {
    pgPool = new pg.Pool({ connectionString: config.databaseUrl })
    await pgPool.query('SELECT 1')
    dbInstance = drizzlePg(pgPool, { schema })
    console.log('[db] Connected to PostgreSQL via DATABASE_URL')
  } else {
    fs.mkdirSync(config.pgDataDir, { recursive: true })
    pgliteClient = new PGlite(config.pgDataDir)
    await pgliteClient.waitReady
    dbInstance = drizzlePglite(pgliteClient, { schema }) as unknown as Db
    console.log(`[db] Using embedded PostgreSQL (PGlite) at ${config.pgDataDir}`)
  }

  return dbInstance
}

export function getDb(): Db {
  if (!dbInstance) {
    throw new Error('Database not initialized. Call initDatabase() first.')
  }
  return dbInstance
}

export async function execRawSql(sqlText: string): Promise<void> {
  if (pgPool) {
    await pgPool.query(sqlText)
  } else if (pgliteClient) {
    await pgliteClient.exec(sqlText)
  } else {
    throw new Error('Database client not initialized')
  }
}

export async function closeDatabase(): Promise<void> {
  if (pgPool) {
    await pgPool.end()
    pgPool = null
  }
  if (pgliteClient) {
    await pgliteClient.close()
    pgliteClient = null
  }
  dbInstance = null
}
