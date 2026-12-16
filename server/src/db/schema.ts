import { boolean, integer, pgTable, text, timestamp } from 'drizzle-orm/pg-core'

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  email: text('email').unique(),
  passwordHash: text('password_hash'),
  displayName: text('display_name').notNull().default('访客作者'),
  isGuest: boolean('is_guest').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const works = pgTable('works', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  author: text('author').notNull().default('作者'),
  authorRole: text('author_role').notNull().default('数字出版创作者'),
  template: text('template').notNull().default('新闻作品集'),
  theme: text('theme').notNull().default(''),
  draft: boolean('draft').notNull().default(false),
  shareCode: text('share_code').notNull().unique(),
  sharePin: text('share_pin'),
  outlineStep: integer('outline_step').notNull().default(1),
  outlineConfirmed: boolean('outline_confirmed').notNull().default(false),
  selectedCoverId: text('selected_cover_id').notNull().default(''),
  voicePreset: text('voice_preset').notNull().default('warm-male'),
  pdfConfirmedAt: text('pdf_confirmed_at'),
  outlineSummary: text('outline_summary').notNull().default(''),
  outlineSuggestionsJson: text('outline_suggestions_json').notNull().default('[]'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const materials = pgTable('materials', {
  id: text('id').primaryKey(),
  workId: text('work_id')
    .notNull()
    .references(() => works.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  date: text('date').notNull(),
  words: integer('words').notNull().default(0),
  source: text('source').notNull().default('TXT'),
  filename: text('filename').notNull().default(''),
  storagePath: text('storage_path').notNull().default(''),
  content: text('content').notNull().default(''),
  tagsJson: text('tags_json').notNull().default('[]'),
  customTagsJson: text('custom_tags_json').notNull().default('[]'),
  recycled: boolean('recycled').notNull().default(false),
  duplicated: boolean('duplicated').notNull().default(false),
  chapterId: text('chapter_id'),
  authorized: boolean('authorized').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const chapters = pgTable('chapters', {
  id: text('id').primaryKey(),
  workId: text('work_id')
    .notNull()
    .references(() => works.id, { onDelete: 'cascade' }),
  sortOrder: integer('sort_order').notNull().default(0),
  no: text('no').notNull(),
  title: text('title').notNull(),
  intro: text('intro').notNull().default(''),
  contentHtml: text('content_html').notNull().default(''),
  composeMode: text('compose_mode').notNull().default('assist'),
  words: integer('words').notNull().default(0),
  illustrationLabel: text('illustration_label').notNull().default(''),
  illustrationPrompt: text('illustration_prompt').notNull().default(''),
  illustrationUrl: text('illustration_url').notNull().default(''),
  illustrationIsAi: boolean('illustration_is_ai').notNull().default(false),
  audioStatus: text('audio_status').notNull().default('pending'),
  audioUrl: text('audio_url').notNull().default(''),
  audioDuration: text('audio_duration').notNull().default('00:00'),
  plannedSectionsJson: text('planned_sections_json').notNull().default('[]'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const chapterVersions = pgTable('chapter_versions', {
  id: text('id').primaryKey(),
  chapterId: text('chapter_id')
    .notNull()
    .references(() => chapters.id, { onDelete: 'cascade' }),
  workId: text('work_id')
    .notNull()
    .references(() => works.id, { onDelete: 'cascade' }),
  label: text('label').notNull(),
  note: text('note').notNull().default('手动保存当前版本'),
  contentHtml: text('content_html').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const proofreadJobs = pgTable('proofread_jobs', {
  id: text('id').primaryKey(),
  workId: text('work_id')
    .notNull()
    .references(() => works.id, { onDelete: 'cascade' }),
  status: text('status').notNull().default('idle'),
  progress: integer('progress').notNull().default(0),
  currentChapter: text('current_chapter').notNull().default(''),
  errorMessage: text('error_message'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
})

export const errataItems = pgTable('errata_items', {
  id: text('id').primaryKey(),
  jobId: text('job_id')
    .notNull()
    .references(() => proofreadJobs.id, { onDelete: 'cascade' }),
  workId: text('work_id')
    .notNull()
    .references(() => works.id, { onDelete: 'cascade' }),
  chapterId: text('chapter_id'),
  chapter: text('chapter').notNull(),
  location: text('location').notNull().default('正文'),
  type: text('type').notNull(),
  quote: text('quote').notNull(),
  suggestion: text('suggestion').notNull(),
  status: text('status').notNull().default('pending'),
})

export const coverCandidates = pgTable('cover_candidates', {
  id: text('id').primaryKey(),
  workId: text('work_id')
    .notNull()
    .references(() => works.id, { onDelete: 'cascade' }),
  key: text('key').notNull(),
  name: text('name').notNull(),
  desc: text('description').notNull().default(''),
  paletteJson: text('palette_json').notNull().default('["#2f3a3d","#8fa6a0","#e9e2d4"]'),
  imageUrl: text('image_url').notNull(),
  isAi: boolean('is_ai').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})
