import { execRawSql } from './index.js'

const MIGRATION_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE,
  password_hash TEXT,
  display_name TEXT NOT NULL DEFAULT '访客作者',
  is_guest BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS works (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  author TEXT NOT NULL DEFAULT '作者',
  author_role TEXT NOT NULL DEFAULT '数字出版创作者',
  template TEXT NOT NULL DEFAULT '新闻作品集',
  theme TEXT NOT NULL DEFAULT '',
  draft BOOLEAN NOT NULL DEFAULT FALSE,
  share_code TEXT NOT NULL UNIQUE,
  share_pin TEXT,
  outline_step INTEGER NOT NULL DEFAULT 1,
  outline_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  selected_cover_id TEXT NOT NULL DEFAULT '',
  voice_preset TEXT NOT NULL DEFAULT 'warm-male',
  pdf_confirmed_at TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS materials (
  id TEXT PRIMARY KEY,
  work_id TEXT NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  date TEXT NOT NULL,
  words INTEGER NOT NULL DEFAULT 0,
  source TEXT NOT NULL DEFAULT 'TXT',
  filename TEXT NOT NULL DEFAULT '',
  storage_path TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  tags_json TEXT NOT NULL DEFAULT '[]',
  custom_tags_json TEXT NOT NULL DEFAULT '[]',
  recycled BOOLEAN NOT NULL DEFAULT FALSE,
  duplicated BOOLEAN NOT NULL DEFAULT FALSE,
  chapter_id TEXT,
  authorized BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS chapters (
  id TEXT PRIMARY KEY,
  work_id TEXT NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  no TEXT NOT NULL,
  title TEXT NOT NULL,
  intro TEXT NOT NULL DEFAULT '',
  content_html TEXT NOT NULL DEFAULT '',
  compose_mode TEXT NOT NULL DEFAULT 'assist',
  words INTEGER NOT NULL DEFAULT 0,
  illustration_label TEXT NOT NULL DEFAULT '',
  illustration_prompt TEXT NOT NULL DEFAULT '',
  illustration_url TEXT NOT NULL DEFAULT '',
  illustration_is_ai BOOLEAN NOT NULL DEFAULT FALSE,
  audio_status TEXT NOT NULL DEFAULT 'pending',
  audio_url TEXT NOT NULL DEFAULT '',
  audio_duration TEXT NOT NULL DEFAULT '00:00',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS chapter_versions (
  id TEXT PRIMARY KEY,
  chapter_id TEXT NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  work_id TEXT NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '手动保存当前版本',
  content_html TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS proofread_jobs (
  id TEXT PRIMARY KEY,
  work_id TEXT NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'idle',
  progress INTEGER NOT NULL DEFAULT 0,
  current_chapter TEXT NOT NULL DEFAULT '',
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS errata_items (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES proofread_jobs(id) ON DELETE CASCADE,
  work_id TEXT NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  chapter_id TEXT,
  chapter TEXT NOT NULL,
  location TEXT NOT NULL DEFAULT '正文',
  type TEXT NOT NULL,
  quote TEXT NOT NULL,
  suggestion TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
);

CREATE TABLE IF NOT EXISTS cover_candidates (
  id TEXT PRIMARY KEY,
  work_id TEXT NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  palette_json TEXT NOT NULL DEFAULT '["#2f3a3d","#8fa6a0","#e9e2d4"]',
  image_url TEXT NOT NULL,
  is_ai BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_works_user_id ON works(user_id);
CREATE INDEX IF NOT EXISTS idx_materials_work_id ON materials(work_id);
CREATE INDEX IF NOT EXISTS idx_chapters_work_id ON chapters(work_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_versions_chapter_id ON chapter_versions(chapter_id);
CREATE INDEX IF NOT EXISTS idx_errata_work_id ON errata_items(work_id);
CREATE INDEX IF NOT EXISTS idx_covers_work_id ON cover_candidates(work_id);

ALTER TABLE works ADD COLUMN IF NOT EXISTS outline_summary TEXT NOT NULL DEFAULT '';
ALTER TABLE works ADD COLUMN IF NOT EXISTS outline_suggestions_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE chapters ADD COLUMN IF NOT EXISTS planned_sections_json TEXT NOT NULL DEFAULT '[]';
`

export async function runMigrations(): Promise<void> {
  await execRawSql(MIGRATION_SQL)
  console.log('[db] Schema migrations ensured')
}
