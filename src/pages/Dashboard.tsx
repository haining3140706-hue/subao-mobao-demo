import { useState } from 'react'
import {
  BookOpen, FileText, Headphones, ArrowRight, Plus, Clock,
  CheckCircle2, User, LogOut, Trash2, Database,
} from 'lucide-react'
import Seal from '@/components/Seal'
import Modal from '@/components/Modal'
import { CoverTitle } from '@/components/CoverTitle'
import { StepTrail } from '@/components/StepNav'
import { work } from '@/data/mock'
import { assetUrl } from '@/lib/asset'
import { audioMinutesOf } from '@/lib/deliverables'
import { STEP_META, STEP_ORDER } from '@/data/steps'
import { countWords, useDemo } from '@/store/demo'
import type { StepId } from '@/types'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

const templates = ['新闻作品集', '人物访谈集', '个人文集', '地方文化专题']

const capabilities = [
  {
    no: '01',
    title: 'AI 智能编纂',
    desc: '原稿整理、辅助编纂、辅助创作三种模式按章设定，AI 协同组织章节，作者逐项把关。',
  },
  {
    no: '02',
    title: '智能审校把关',
    desc: '覆盖字词标点、体例格式、表述一致性、事实疑点与导向风险，直接输出可修订批注稿。',
  },
  {
    no: '03',
    title: '多形态成果交付',
    desc: '同步产出 PDF 图文版、H5 移动阅读端与章节有声读物，一键核验并打包交付。',
  },
]

export default function Dashboard({ onOpenStep }: { onOpenStep: (step: StepId) => void }) {
  const {
    backendConnected, user, capabilities: caps, worksList, activeWorkId,
    selectWork, deleteWork, login, register, logout,
    workTitle, workAuthor, workTemplate, workTheme, draft, completion, createWork,
    materialPool, recycled, chaptersList, coversList,
    uploads, audioState, audioDurations, cover, content, showToast,
  } = useDemo()

  const [createOpen, setCreateOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [tpl, setTpl] = useState(templates[0])

  const [authOpen, setAuthOpen] = useState(false)
  const [authMode, setAuthMode] = useState<'register' | 'login'>('register')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [authBusy, setAuthBusy] = useState(false)
  const [authError, setAuthError] = useState('')

  const resumeStep = STEP_ORDER.find((s) => !completion[s]) ?? 'produce'
  const doneCount = STEP_ORDER.filter((s) => completion[s]).length
  const coverImg = coversList.find((c) => c.id === cover)?.img ?? assetUrl('images/cover-red.jpg')
  const liveWords = chaptersList.reduce((sum, c) => sum + countWords(content[c.id] ?? ''), 0)
  const activeMaterialsCount =
    materialPool.filter((m) => !recycled.includes(m.id)).length + uploads.length
  const readyAudioCount = chaptersList.filter((c) => audioState[c.id] === 'ready').length
  const audioMinutes = backendConnected
    ? audioMinutesOf(audioState, chaptersList, audioDurations)
    : draft
      ? audioMinutesOf(audioState, chaptersList)
      : work.stats.audioMinutes

  const create = async () => {
    const trimmed = name.trim()
    if (!trimmed || creating) return
    setCreating(true)
    try {
      const ok = await createWork(trimmed, tpl)
      if (!ok) return
      setCreateOpen(false)
      setName('')
      showToast(`已创建新作品《${trimmed}》，请导入稿件或直接进入目录策划`)
      onOpenStep('materials')
    } finally {
      setCreating(false)
    }
  }

  const submitAuth = async () => {
    setAuthError('')
    setAuthBusy(true)
    try {
      if (authMode === 'register') {
        await register(email, password, displayName)
      } else {
        await login(email, password)
      }
      setAuthOpen(false)
      setEmail('')
      setPassword('')
      setDisplayName('')
    } catch (err) {
      setAuthError((err as Error).message || '认证失败')
    } finally {
      setAuthBusy(false)
    }
  }

  const authorBadgeChar = (user?.displayName || workAuthor || '沈').slice(0, 1)

  return (
    <div className="min-h-dvh paper-texture flex flex-col">
      <a className="skip-link" href="#main-content">跳至主内容</a>

      <header className="border-b bg-card sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Seal size={34} />
            <div className="min-w-0">
              <div className="font-serif-cn text-lg leading-tight tracking-wide">苏报墨宝</div>
              <div className="text-xs text-muted-foreground truncate">人人都是出版家 · AI 智能编纂与数字作品服务平台</div>
            </div>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            {backendConnected ? (
              <Badge
                variant="outline"
                className="text-emerald-800 border-emerald-200 bg-emerald-50/70 font-normal hidden sm:inline-flex gap-1.5"
              >
                <Database className="w-3 h-3" />
                <span>{caps?.llm ? 'AI 编纂在线' : '在线工作台'}</span>
              </Badge>
            ) : (
              <Badge variant="outline" className="text-muted-foreground font-normal hidden sm:inline-flex">
                演示环境 Demo
              </Badge>
            )}

            {backendConnected ? (
              user && !user.isGuest ? (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground hidden sm:inline">{user.displayName}</span>
                  <button
                    type="button"
                    onClick={() => void logout()}
                    title="退出登录"
                    className="inline-flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-md border hover:bg-accent transition-colors cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">退出</span>
                  </button>
                </div>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs gap-1.5"
                  onClick={() => {
                    setAuthMode('register')
                    setAuthError('')
                    setAuthOpen(true)
                  }}
                >
                  <User className="w-3.5 h-3.5" />
                  <span>绑定账号 / 登录</span>
                </Button>
              )
            ) : (
              <div
                className="w-8 h-8 rounded-full bg-primary/10 border border-primary/20 text-primary flex items-center justify-center font-serif-cn text-sm select-none"
                title={`当前作者：${workAuthor}`}
              >
                {authorBadgeChar}
              </div>
            )}
          </div>
        </div>
      </header>

      <main id="main-content" className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-10 flex-1">
        <div className="m-enter flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <p className="text-xs font-medium text-primary mb-1.5">编辑工作台</p>
            <h1 className="font-serif-cn text-3xl sm:text-[32px] font-bold tracking-tight leading-tight">
              我的作品
            </h1>
            <p className="text-sm text-muted-foreground mt-2">
              素材成书 · 图文有声 · 专业把关 —— 让每一篇文章都有归宿
            </p>
          </div>
          <Button className="gap-2 shrink-0 self-start sm:self-auto" onClick={() => setCreateOpen(true)}>
            <Plus className="w-4 h-4" />
            <span>创建新作品</span>
          </Button>
        </div>

        <section
          aria-label="工作台数据概览"
          className="m-enter-delay-1 grid grid-cols-2 md:grid-cols-4 rounded-xl border bg-card divide-y md:divide-y-0 md:divide-x mb-8 overflow-hidden"
        >
          {[
            { label: '进行中作品', value: `${backendConnected ? Math.max(1, worksList.length) : 1}`, unit: '部' },
            { label: '收录稿件', value: `${backendConnected ? activeMaterialsCount : draft ? uploads.length : materialPool.length}`, unit: '篇' },
            { label: '有声时长', value: `${audioMinutes}`, unit: '分钟' },
            {
              label: '累计字数',
              value: backendConnected || draft
                ? liveWords > 0
                  ? (liveWords / 10000).toFixed(2)
                  : '0'
                : work.stats.words.replace('万字', ''),
              unit: '万字',
            },
          ].map((s) => (
            <div key={s.label} className="px-5 py-4 flex flex-col justify-between">
              <span className="text-xs text-muted-foreground">{s.label}</span>
              <div className="mt-1.5 flex items-baseline gap-1.5">
                <span className="font-serif-cn text-2xl sm:text-[26px] font-bold text-foreground tabular-nums leading-none">
                  {s.value}
                </span>
                <span className="text-xs text-muted-foreground">{s.unit}</span>
              </div>
            </div>
          ))}
        </section>

        {/* 当前激活作品主卡 */}
        <section aria-label="当前作品" className="m-enter-delay-2 mb-10">
          <div
            role="button"
            tabIndex={0}
            onClick={() => onOpenStep(resumeStep)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                onOpenStep(resumeStep)
              }
            }}
            className="group cursor-pointer m-card-link bg-card border rounded-xl overflow-hidden text-left"
          >
            <div className="flex flex-col sm:flex-row">
              <div className="w-full h-44 sm:h-auto sm:min-h-[224px] sm:w-44 shrink-0 relative overflow-hidden bg-[#26211b]">
                <img
                  key={coverImg}
                  src={coverImg}
                  alt={`《${workTitle}》作品封面`}
                  className="m-zoom-img absolute inset-0 w-full h-full object-cover opacity-90"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-black/20 to-black/30" />
                <div className="absolute inset-0 flex items-center justify-center p-5">
                  <CoverTitle title={workTitle} size="md" responsiveVertical />
                </div>
                <div className="absolute bottom-3.5 right-3.5 w-6 h-6 rounded-[3px] bg-primary flex items-center justify-center text-primary-foreground text-[11px] font-serif-cn border border-white/20">
                  {authorBadgeChar}
                </div>
              </div>

              <div className="flex-1 p-6 flex flex-col justify-between min-w-0">
                <div>
                  <div className="flex items-center gap-2.5 mb-2 flex-wrap">
                    <h2 className="font-serif-cn text-xl font-bold tracking-tight">{workTitle}</h2>
                    <Badge variant="secondary" className="font-normal">{workTemplate}</Badge>
                    {draft && activeMaterialsCount === 0 ? (
                      <Badge variant="outline" className="text-amber-800 border-amber-300 bg-amber-50/70 font-normal">
                        草稿 · 待导入素材
                      </Badge>
                    ) : (
                      <Badge
                        variant="outline"
                        className={cn(
                          'font-normal',
                          completion.produce
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        )}
                      >
                        {completion.produce ? '成果已就绪' : '编纂进行中'}
                      </Badge>
                    )}
                  </div>

                  <p className="text-sm text-muted-foreground leading-relaxed mb-4 max-w-2xl">
                    {workTheme || '导入稿件后由 AI 协同梳理章节，逐步形成图文有声作品。'}
                  </p>

                  <div className="flex items-center gap-x-6 gap-y-2 text-xs text-foreground/80 mb-5 flex-wrap tabular-nums">
                    <span className="inline-flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5 text-muted-foreground" />
                      {activeMaterialsCount} 篇稿件
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <BookOpen className="w-3.5 h-3.5 text-muted-foreground" />
                      {draft || backendConnected ? `${liveWords} 字` : work.stats.words}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Headphones className="w-3.5 h-3.5 text-muted-foreground" />
                      {readyAudioCount}/{chaptersList.length} 章有声
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                      <Clock className="w-3.5 h-3.5" />
                      {backendConnected ? '已实时持久化至数据库' : '最近编辑 今天 10:24'}
                    </span>
                  </div>
                </div>

                <div className="pt-3 border-t border-border/60">
                  <StepTrail step={resumeStep} completion={completion} />
                </div>
              </div>

              <div className="hidden sm:flex items-center pr-6 pl-2">
                <span className="w-10 h-10 rounded-full border border-border flex items-center justify-center text-muted-foreground group-hover:bg-primary group-hover:text-primary-foreground group-hover:border-primary transition-colors">
                  <ArrowRight className="w-4 h-4 m-arrow" />
                </span>
              </div>
            </div>

            <div className="border-t bg-secondary/45 px-6 py-2.5 flex items-center justify-between gap-4 text-xs text-muted-foreground">
              <div className="flex items-center gap-2 min-w-0">
                {completion[resumeStep] ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                ) : (
                  <ArrowRight className="w-3.5 h-3.5 text-primary shrink-0 m-arrow" />
                )}
                <span className="truncate">
                  点击继续：下一步是「
                  <span className="text-foreground font-medium">
                    {STEP_META.find((s) => s.id === resumeStep)?.name}
                  </span>
                  」 · 已完成 <span className="tabular-nums">{doneCount}/{STEP_ORDER.length}</span> 步
                </span>
              </div>
              <div className="hidden sm:flex items-center gap-2 shrink-0">
                <div className="w-24 h-1.5 rounded-full bg-border/80 overflow-hidden">
                  <div
                    className="h-full bg-primary rounded-full transition-all duration-300"
                    style={{ width: `${(doneCount / STEP_ORDER.length) * 100}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 全栈模式多作品切换栏 */}
        {backendConnected && worksList.length > 1 && (
          <section aria-label="全部作品列表" className="mb-12">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-serif-cn text-base font-bold">全部作品（{worksList.length}）</h2>
              <span className="text-xs text-muted-foreground">点击切换当前工作区作品</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {worksList.map((w) => {
                const isActive = w.id === activeWorkId
                return (
                  <div
                    key={w.id}
                    onClick={() => void selectWork(w.id)}
                    className={cn(
                      'rounded-xl border bg-card p-4 flex items-start gap-3.5 cursor-pointer transition-colors',
                      isActive ? 'border-primary bg-primary/[0.025]' : 'hover:border-foreground/30'
                    )}
                  >
                    <img
                      src={w.coverUrl}
                      alt={w.title}
                      className="w-12 h-16 rounded object-cover border shrink-0 bg-[#26211b]"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="font-serif-cn font-bold text-sm truncate">{w.title}</span>
                        {isActive && <Badge variant="secondary" className="text-[10px] px-1.5 py-0">当前</Badge>}
                      </div>
                      <div className="text-xs text-muted-foreground mt-1">{w.template}</div>
                      <div className="text-xs text-muted-foreground mt-1.5 tabular-nums">
                        {w.stats.articles} 篇 · {w.stats.wordsNum} 字 · {w.stats.chapters} 章
                      </div>
                    </div>
                    {worksList.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          void deleteWork(w.id)
                        }}
                        title="删除作品"
                        className="p-1.5 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          </section>
        )}

        <section aria-label="平台核心能力" className="border-t pt-8">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {capabilities.map((c) => (
              <div key={c.no} className="space-y-2">
                <div className="flex items-center gap-2.5">
                  <span className="font-serif-cn text-xs text-primary font-bold tabular-nums">{c.no}</span>
                  <span className="w-4 h-px bg-border" />
                  <h3 className="font-serif-cn text-base font-bold text-foreground">{c.title}</h3>
                </div>
                <p className="text-sm text-muted-foreground leading-relaxed">{c.desc}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t bg-card/60 mt-12">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>苏州新闻出版集团 × 数传集团</span>
          <span>作者主导 · AI 协同 · 专业把关 · 成果可用</span>
        </div>
      </footer>

      {/* 创建新作品弹窗 */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="创建新作品"
        width={460}
        bodyClassName="px-6 py-5"
        footer={
          <>
            <Button variant="outline" disabled={creating} onClick={() => setCreateOpen(false)}>取消</Button>
            <Button onClick={() => void create()} disabled={!name.trim() || creating}>
              {creating ? '创建中…' : '创建作品'}
            </Button>
          </>
        }
      >
        <div className="space-y-5">
          <div>
            <label htmlFor="new-work-name" className="text-sm font-medium block mb-1.5">
              作品名称
            </label>
            <input
              id="new-work-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && create()}
              placeholder="例如：沧浪笔记——我的记者三十年"
              className="w-full h-11 rounded-md border bg-background px-3.5 text-sm outline-none focus:border-primary transition-colors"
            />
          </div>
          <div>
            <span className="text-sm font-medium block mb-1.5">作品模板</span>
            <div className="grid grid-cols-2 gap-2.5" role="radiogroup" aria-label="选择作品模板">
              {templates.map((t) => (
                <button
                  key={t}
                  type="button"
                  role="radio"
                  aria-checked={tpl === t}
                  onClick={() => setTpl(t)}
                  className={cn(
                    'rounded-md border px-3.5 py-2.5 text-sm text-left transition-colors',
                    tpl === t
                      ? 'border-primary bg-primary/5 text-primary font-medium'
                      : 'bg-background hover:bg-accent'
                  )}
                >
                  {t}
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              模板提供推荐章节框架、内容准备提示与制作步骤引导。
            </p>
          </div>
          <div className="rounded-lg bg-secondary/70 px-3.5 py-2.5 text-xs text-muted-foreground leading-relaxed">
            创建后将从「素材整理」起步：流程进度与统计归零，不会沿用上一部作品的稿件与成果。
          </div>
        </div>
      </Modal>

      {/* 账号登录 / 绑定弹窗 */}
      <Modal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        title={authMode === 'register' ? '绑定邮箱账号（保留现有作品）' : '登录已有账号'}
        width={420}
        bodyClassName="px-6 py-5"
        footer={
          <>
            <Button variant="outline" onClick={() => setAuthOpen(false)}>取消</Button>
            <Button onClick={() => void submitAuth()} disabled={authBusy || !email.trim() || password.length < 6}>
              {authBusy ? '处理中…' : authMode === 'register' ? '完成注册' : '立即登录'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="flex gap-2 border-b pb-2">
            {(['register', 'login'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => { setAuthMode(m); setAuthError('') }}
                className={cn(
                  'px-3 py-1 text-xs rounded-md cursor-pointer transition-colors',
                  authMode === m ? 'bg-primary text-primary-foreground font-medium' : 'text-muted-foreground hover:bg-accent'
                )}
              >
                {m === 'register' ? '注册并绑定当前工作区' : '已有账号登录'}
              </button>
            ))}
          </div>
          {authMode === 'register' && (
            <div>
              <label className="text-xs font-medium block mb-1">作者署名称呼</label>
              <input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="例如：沈砚秋"
                className="w-full h-10 rounded-md border bg-background px-3 text-sm outline-none focus:border-primary"
              />
            </div>
          )}
          <div>
            <label className="text-xs font-medium block mb-1">邮箱</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              className="w-full h-10 rounded-md border bg-background px-3 text-sm outline-none focus:border-primary"
            />
          </div>
          <div>
            <label className="text-xs font-medium block mb-1">密码（至少 6 位）</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void submitAuth()}
              placeholder="请输入密码"
              className="w-full h-10 rounded-md border bg-background px-3 text-sm outline-none focus:border-primary"
            />
          </div>
          {authError && <p className="text-xs text-destructive">{authError}</p>}
        </div>
      </Modal>
    </div>
  )
}
