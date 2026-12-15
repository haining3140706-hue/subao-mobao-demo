import { useState } from 'react'
import { BookOpen, FileText, Headphones, ArrowRight, Plus, Clock, CheckCircle2 } from 'lucide-react'
import Seal from '@/components/Seal'
import Modal from '@/components/Modal'
import { StepTrail } from '@/components/StepNav'
import { chapters, coverCandidates, materials, work } from '@/data/mock'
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
    workTitle, workTemplate, draft, completion, createWork,
    uploads, audioState, cover, content, showToast,
  } = useDemo()
  const [createOpen, setCreateOpen] = useState(false)
  const [name, setName] = useState('')
  const [tpl, setTpl] = useState(templates[0])

  const resumeStep = STEP_ORDER.find((s) => !completion[s]) ?? 'produce'
  const doneCount = STEP_ORDER.filter((s) => completion[s]).length
  const coverImg = coverCandidates.find((c) => c.id === cover)?.img ?? assetUrl('images/cover-red.jpg')
  const draftWords = chapters.reduce((sum, c) => sum + countWords(content[c.id] ?? ''), 0)

  const create = () => {
    const trimmed = name.trim()
    if (!trimmed) return
    createWork(trimmed, tpl)
    setCreateOpen(false)
    setName('')
    showToast(`已创建新作品《${trimmed}》，请先导入稿件`)
    onOpenStep('materials')
  }

  return (
    <div className="min-h-dvh paper-texture flex flex-col">
      <a className="skip-link" href="#main-content">跳至主内容</a>

      {/* 顶部品牌栏：不透明宣纸白底 + 1px 细线 */}
      <header className="border-b bg-card sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Seal size={34} />
            <div className="min-w-0">
              <div className="font-serif-cn text-lg leading-tight tracking-wide">苏报墨宝</div>
              <div className="text-xs text-muted-foreground truncate">人人都是出版家 · AI 智能编纂与数字作品服务平台</div>
            </div>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <Badge variant="outline" className="text-muted-foreground font-normal hidden sm:inline-flex">
              演示环境 Demo
            </Badge>
            <div
              className="w-8 h-8 rounded-full bg-primary/10 border border-primary/20 text-primary flex items-center justify-center font-serif-cn text-sm select-none"
              title={`当前作者：${work.author}`}
            >
              沈
            </div>
          </div>
        </div>
      </header>

      <main id="main-content" className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-10 flex-1">
        {/* 页首标题行 */}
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

        {/* 统一账簿式统计栏（单层边框 + 细线分隔，零嵌套） */}
        <section
          aria-label="工作台数据概览"
          className="m-enter-delay-1 grid grid-cols-2 md:grid-cols-4 rounded-xl border bg-card divide-y md:divide-y-0 md:divide-x mb-8 overflow-hidden"
        >
          {[
            { label: '进行中作品', value: '1', unit: '部' },
            { label: '收录稿件', value: draft ? `${uploads.length}` : `${materials.length}`, unit: '篇' },
            { label: '有声时长', value: draft ? `${audioMinutesOf(audioState)}` : `${work.stats.audioMinutes}`, unit: '分钟' },
            {
              label: '累计字数',
              value: draft ? (draftWords > 0 ? (draftWords / 10000).toFixed(2) : '0') : work.stats.words.replace('万字', ''),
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

        {/* 进行中的作品主卡 */}
        <section aria-label="当前作品" className="m-enter-delay-2 mb-12">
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
              {/* 书封预览（随选定封面同步，悬停 1.03 帧内缓放） */}
              <div className="w-full h-44 sm:h-auto sm:w-48 shrink-0 relative flex items-center justify-center p-6 overflow-hidden bg-[#26211b]">
                <img
                  src={coverImg}
                  alt={`《${workTitle}》作品封面`}
                  className="m-zoom-img absolute inset-0 w-full h-full object-cover opacity-90"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-black/20 to-black/30" />
                <div className="sm:writing-vertical font-serif-cn text-white text-xl font-bold relative drop-shadow-[0_1px_4px_rgba(0,0,0,0.65)] text-center">
                  {workTitle}
                </div>
                <div className="absolute bottom-3.5 right-3.5 w-6 h-6 rounded-[3px] bg-primary flex items-center justify-center text-primary-foreground text-[11px] font-serif-cn border border-white/20">
                  沈
                </div>
              </div>

              {/* 作品档案信息 */}
              <div className="flex-1 p-6 flex flex-col justify-between min-w-0">
                <div>
                  <div className="flex items-center gap-2.5 mb-2 flex-wrap">
                    <h2 className="font-serif-cn text-xl font-bold tracking-tight">{workTitle}</h2>
                    <Badge variant="secondary" className="font-normal">{workTemplate}</Badge>
                    {draft ? (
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
                    {draft ? '新建草稿：导入稿件后由 AI 协同梳理章节，逐步形成图文有声作品。' : work.theme}
                  </p>

                  <div className="flex items-center gap-x-6 gap-y-2 text-xs text-foreground/80 mb-5 flex-wrap tabular-nums">
                    <span className="inline-flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5 text-muted-foreground" />
                      {draft ? uploads.length : work.stats.articles} 篇稿件
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <BookOpen className="w-3.5 h-3.5 text-muted-foreground" />
                      {draft ? `${draftWords} 字` : work.stats.words}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Headphones className="w-3.5 h-3.5 text-muted-foreground" />
                      {work.stats.chapters} 章有声
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                      <Clock className="w-3.5 h-3.5" />
                      最近编辑 今天 10:24
                    </span>
                  </div>
                </div>

                {/* 五步流程轨迹 */}
                <div className="pt-3 border-t border-border/60">
                  <StepTrail step={resumeStep} completion={completion} />
                </div>
              </div>

              {/* 右侧进入箭头 */}
              <div className="hidden sm:flex items-center pr-6 pl-2">
                <span className="w-10 h-10 rounded-full border border-border flex items-center justify-center text-muted-foreground group-hover:bg-primary group-hover:text-primary-foreground group-hover:border-primary transition-colors">
                  <ArrowRight className="w-4 h-4 m-arrow" />
                </span>
              </div>
            </div>

            {/* 底部续接提示栏 */}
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

        {/* 能力说明：克制的出版索引栏（非链接内容不做虚假悬停动效） */}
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
            <Button variant="outline" onClick={() => setCreateOpen(false)}>取消</Button>
            <Button onClick={create} disabled={!name.trim()}>创建作品</Button>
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
    </div>
  )
}
