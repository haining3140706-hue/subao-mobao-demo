import { useEffect, useRef, useState } from 'react'
import {
  ListTree, Sparkles, Plus, Lightbulb, Check,
  PenLine, BookUp, FileStack, Download, Square, PlayCircle,
  ChevronRight, ArrowRight, ArrowUp, ArrowDown, Trash2,
} from 'lucide-react'
import { api } from '@/lib/api'
import { useDemo } from '@/store/demo'
import { composeModeMeta } from '@/data/composeModes'
import { downloadText } from '@/lib/deliverables'
import type { ComposeMode } from '@/types'
import Modal from '@/components/Modal'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

type WriteMode = 'theme' | 'reference' | 'outline'

const writeModes: { id: WriteMode; name: string; desc: string; icon: typeof PenLine; compose: ComposeMode }[] = [
  { id: 'theme', name: '输入主题生成', desc: '描述成书主题，AI 结合已导入素材生成大纲并创作', icon: PenLine, compose: 'create' },
  { id: 'reference', name: '参考书稿写作', desc: '上传参考书稿，AI 辅助润色、衔接与扩充', icon: BookUp, compose: 'assist' },
  { id: 'outline', name: '基于大纲写作', desc: '已有大纲与成熟稿件，整理体例后直接成书', icon: FileStack, compose: 'original' },
]

const buildFallbackOutlineText = (bookTitle: string) => `《${bookTitle}》作品大纲

前言  巷子不怕老
——说明稿件时间跨度与“真实素材优先”的整理原则

第一章  巷陌光阴
1.1 观前街的清晨：老字号的第一炉蟹壳黄
1.2 平江路记事：一条古巷的三十年
1.3 山塘夜泊：水巷人家的灯火
本章导读：从晨雾到灯火，古巷是苏州最深的家底。

第二章  手上有活
2.1 评弹艺人金丽生：弦索声里五十年
2.2 缂丝传人王金山：一寸缂丝一寸金
2.3 陆巷古村的老茶客
本章导读：手艺人的一生，是把一件事做到极致。

第三章  新城生长
3.1 园区奠基那一天：从水田到新城
3.2 金鸡湖畔：一座新城的生长年轮
3.3 轨道上的苏州：地铁一号线通车记
本章导读：三篇现场报道连成一部园区微观建设史。

第四章  烟火滋味
4.1 葑门横街：一街烟火半城鲜
4.2 冬至大如年：苏州人的一碗冬酿酒
4.3 一碗枫镇大肉面的夏天
本章导读：苏州人的日子，是用味道记住的。

第五章  园冶新声
5.1 网师园夜花园：月到风来亭上听箫
5.2 拙政园的四时：一位园艺师的守望
5.3 博物馆西馆开馆记：吴地遗珍的新家
本章导读：园林没有老去，只是换了一种方式与人相处。

后记  把日子过成新的样子`

interface ExtraSection {
  id: string
  no: string
  title: string
}

interface Props {
  chapterModes: Record<string, ComposeMode>
  onModeChange: (chapterId: string, mode: ComposeMode) => void
  onEnterCompose: (chapterId?: string) => void
  wizardStep: 1 | 2
  onWizardStepChange: (s: 1 | 2) => void
  confirmed: boolean
  onConfirm: () => void
}

export default function Outline({
  chapterModes, onModeChange, onEnterCompose,
  wizardStep, onWizardStepChange, confirmed, onConfirm,
}: Props) {
  const {
    backendConnected, activeWorkId, workTitle, draft,
    materialPool, chaptersList, outlineSummary, outlineSuggestions,
    applyOutline, saveChapters, showToast,
  } = useDemo()

  const [mode, setMode] = useState<WriteMode>('reference')
  const [theme, setTheme] = useState('将历年报道整理为以城市变迁为线索的新闻文集')
  const [shiftTheme, setShiftTheme] = useState('')
  const [pastedOutline, setPastedOutline] = useState('')
  const [refDirection, setRefDirection] = useState<'keep' | 'shift'>('keep')
  const [modal, setModal] = useState<'closed' | 'generating' | 'done'>('closed')
  const [applying, setApplying] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [saveAsNewWork, setSaveAsNewWork] = useState(true)
  const [hasStep2, setHasStep2] = useState(false)
  const hasExistingManuscript = chaptersList.reduce((sum, c) => sum + (c.words || 0), 0) >= 200
  const showSaveAsNewOption = mode === 'theme' && hasExistingManuscript
  const [streamed, setStreamed] = useState('')
  const [chapterOrder, setChapterOrder] = useState<string[]>(() => chaptersList.map((c) => c.id))
  const [extras, setExtras] = useState<ExtraSection[]>([])
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  const normalizedOrder = [
    ...chapterOrder.filter((id) => chaptersList.some((c) => c.id === id)),
    ...chaptersList.map((c) => c.id).filter((id) => !chapterOrder.includes(id)),
  ]
  const orderedChapters = normalizedOrder
    .map((id) => chaptersList.find((c) => c.id === id))
    .filter((c): c is NonNullable<typeof c> => Boolean(c))

  const fallbackOutline = buildFallbackOutlineText(workTitle)
  const streamPct =
    modal === 'done'
      ? 100
      : Math.min(96, Math.round((streamed.length / Math.max(320, fallbackOutline.length)) * 100))

  const generate = () => {
    if (timer.current) clearInterval(timer.current)
    abortRef.current?.abort()
    setModal('generating')
    setStreamed('')

    if (backendConnected && activeWorkId) {
      const ctrl = new AbortController()
      abortRef.current = ctrl
      const modeName = writeModes.find((m) => m.id === mode)?.name ?? '参考书稿写作'
      const directionLabel =
        mode === 'reference'
          ? refDirection === 'keep'
            ? '保持原稿主题和方向'
            : '在原稿基础上转向新主题'
          : mode === 'theme'
            ? theme
            : '基于作者提供的大纲目录'

      const promptPayload =
        mode === 'outline'
          ? pastedOutline
          : mode === 'reference'
            ? refDirection === 'shift'
              ? shiftTheme
              : ''
            : theme

      void api
        .streamOutline(
          activeWorkId,
          {
            mode: modeName,
            direction: directionLabel,
            prompt: promptPayload,
          },
          (delta) => setStreamed((prev) => prev + delta),
          ctrl.signal
        )
        .then(() => {
          setModal('done')
        })
        .catch((err) => {
          if ((err as Error).name === 'AbortError') {
            setModal('done')
            return
          }
          setModal('done')
          showToast((err as Error).message || '大纲生成遇到异常', 'info')
        })
      return
    }

    let i = 0
    timer.current = setInterval(() => {
      i += 14
      setStreamed(fallbackOutline.slice(0, i))
      if (i >= fallbackOutline.length) {
        if (timer.current) clearInterval(timer.current)
        timer.current = null
        setModal('done')
      }
    }, 60)
  }

  const stop = () => {
    if (timer.current) {
      clearInterval(timer.current)
      timer.current = null
    }
    abortRef.current?.abort()
    setModal('done')
  }

  useEffect(
    () => () => {
      if (timer.current) clearInterval(timer.current)
      abortRef.current?.abort()
    },
    []
  )

  const finishGeneration = async () => {
    const def = writeModes.find((m) => m.id === mode)!.compose
    const modeName = writeModes.find((m) => m.id === mode)?.name ?? '参考书稿写作'
    const directionLabel =
      mode === 'reference'
        ? refDirection === 'keep'
          ? '保持原稿主题和方向'
          : '在原稿基础上转向新主题'
        : mode === 'theme'
          ? theme
          : '基于作者提供的大纲目录'

    const promptPayload =
      mode === 'outline'
        ? pastedOutline
        : mode === 'reference'
          ? refDirection === 'shift'
            ? shiftTheme
            : ''
          : theme

    if (backendConnected && activeWorkId && streamed.trim()) {
      setApplying(true)
      try {
        await applyOutline({
          outlineText: streamed,
          mode: modeName,
          composeMode: def,
          direction: directionLabel,
          prompt: promptPayload,
          saveAsNewWork: showSaveAsNewOption ? saveAsNewWork : false,
        })
        setHasStep2(true)
        setModal('closed')
        onWizardStepChange(2)
      } catch (err) {
        showToast((err as Error).message || '应用大纲失败', 'info')
      } finally {
        setApplying(false)
      }
      return
    }

    setHasStep2(true)
    setModal('closed')
    onWizardStepChange(2)
    chaptersList.forEach((c) => onModeChange(c.id, def))
  }

  const downloadOutline = () => {
    downloadText(`《${workTitle}》作品大纲.txt`, streamed || fallbackOutline)
    showToast(`《${workTitle}》作品大纲已下载`)
  }

  const moveChapter = (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir
    if (nextIdx < 0 || nextIdx >= normalizedOrder.length) return
    const copy = [...normalizedOrder]
    ;[copy[idx], copy[nextIdx]] = [copy[nextIdx], copy[idx]]
    setChapterOrder(copy)
    const nextList = copy
      .map((id) => chaptersList.find((c) => c.id === id)!)
      .map((c) => ({ id: c.id, no: c.no, title: c.title, intro: c.intro }))
    void saveChapters(nextList).catch(() => {})
    showToast('已调整章节顺序并保存')
  }

  const addExtraSection = () => {
    const hasPreface =
      extras.some((e) => e.no === '前言') || orderedChapters.some((c) => c.no === '前言')
    const hasPostscript =
      extras.some((e) => e.no === '后记') || orderedChapters.some((c) => c.no === '后记')
    if (!hasPostscript) {
      setExtras((prev) => [...prev, { id: `extra-${Date.now()}`, no: '后记', title: '写在最后' }])
      showToast('已在大纲末尾添加「后记」占位章节，确认目录后自动保存')
    } else if (!hasPreface) {
      setExtras((prev) => [{ id: `extra-${Date.now()}`, no: '前言', title: '卷首语' }, ...prev])
      showToast('已在大纲开头添加「前言」占位章节')
    } else {
      showToast('前言与后记均已添加到目录中', 'info')
    }
  }

  const handleConfirm = async () => {
    if (confirming) return
    const merged = [
      ...extras.filter((e) => e.no === '前言').map((e) => ({ no: e.no, title: e.title, intro: '全书总序与整理原则说明' })),
      ...orderedChapters.map((c) => ({ id: c.id, no: c.no, title: c.title, intro: c.intro })),
      ...extras.filter((e) => e.no !== '前言').map((e) => ({ no: e.no, title: e.title, intro: '全书后记与致谢' })),
    ]
    if (extras.length || backendConnected) {
      setConfirming(true)
      try {
        setExtras([])
        await saveChapters(merged, true)
      } catch (err) {
        showToast((err as Error).message || '保存目录失败', 'info')
        return
      } finally {
        setConfirming(false)
      }
    }
    onConfirm()
  }

  const canEnterStep2 =
    confirmed ||
    hasStep2 ||
    wizardStep === 2 ||
    Boolean(outlineSummary) ||
    chaptersList.some((c) => c.plannedSections && c.plannedSections.length > 0)

  return (
    <div className="m-enter">
      <div className="flex flex-wrap items-start sm:items-center justify-between gap-3 mb-1.5">
        <div>
          <h2 className="font-serif-cn text-2xl font-bold tracking-tight">目录策划</h2>
          <p className="text-sm text-muted-foreground mt-1">
            输入创作要求 → 生成作品大纲 → 确认目录与篇目归属，并按章设定编纂方式
          </p>
        </div>
        {wizardStep === 2 && (
          <Button
            className="gap-2 shrink-0"
            disabled={confirming}
            onClick={() => void handleConfirm()}
            variant={confirmed ? 'outline' : 'default'}
          >
            <Check className="w-4 h-4" />
            <span>{confirming ? '正在保存目录…' : confirmed ? '目录已确认 · 继续编纂' : '确认目录并进入编纂'}</span>
          </Button>
        )}
      </div>

      <div className="flex items-center gap-3 mt-5 mb-6">
        {([[1, '输入要求'], [2, '大纲与目录']] as const).map(([n, label], idx) => (
          <div key={n} className="flex items-center gap-3">
            {idx > 0 && <span className="w-10 h-px bg-border" />}
            <button
              type="button"
              onClick={() => (n === 1 ? onWizardStepChange(1) : canEnterStep2 && onWizardStepChange(2))}
              className={cn(
                'flex items-center gap-2',
                (n === 1 || canEnterStep2) ? 'cursor-pointer' : 'cursor-default'
              )}
            >
              <span
                className={cn(
                  'w-6 h-6 rounded-full flex items-center justify-center text-xs font-medium tabular-nums border',
                  wizardStep === n
                    ? 'bg-primary text-primary-foreground border-primary'
                    : wizardStep > n
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                      : 'bg-card text-muted-foreground border-border'
                )}
              >
                {wizardStep > n ? <Check className="w-3.5 h-3.5" /> : n}
              </span>
              <span className={cn('text-sm', wizardStep === n ? 'font-medium text-foreground' : 'text-muted-foreground')}>
                {label}
              </span>
            </button>
          </div>
        ))}
      </div>

      {wizardStep === 1 && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-5" role="radiogroup" aria-label="选择写作方式">
            {writeModes.map((m) => {
              const selected = mode === m.id
              return (
                <button
                  key={m.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setMode(m.id)}
                  className={cn(
                    'text-left rounded-xl border bg-card p-4 transition-colors cursor-pointer',
                    selected
                      ? 'border-primary bg-primary/[0.025]'
                      : 'border-border hover:border-foreground/25'
                  )}
                >
                  <div className="flex items-center gap-2 mb-1.5">
                    <m.icon className={cn('w-4 h-4', selected ? 'text-primary' : 'text-muted-foreground')} />
                    <span className={cn('font-medium text-sm', selected && 'text-primary')}>{m.name}</span>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">{m.desc}</p>
                  <p className="text-xs text-muted-foreground/85 mt-3 pt-2.5 border-t border-border/60">
                    默认编纂方式：<span className="text-foreground/85 font-medium">{composeModeMeta[m.compose].name}</span>
                  </p>
                </button>
              )
            })}
          </div>

          <div className="bg-card border rounded-xl p-5">
            {mode === 'theme' && (
              <>
                <label htmlFor="outline-theme" className="text-sm font-medium block mb-2">成书主题</label>
                <textarea
                  id="outline-theme"
                  value={theme}
                  onChange={(e) => setTheme(e.target.value)}
                  rows={2}
                  className="w-full rounded-md border bg-background px-3.5 py-2.5 text-sm leading-relaxed outline-none focus:border-primary resize-none"
                />
              </>
            )}

            {mode === 'reference' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <div className="text-sm font-medium mb-2.5">创作方向</div>
                  <div className="space-y-2.5">
                    {(
                      [
                        ['keep', '保持原稿的主题和方向', '适用于对既有报道、文集的整理与扩充'],
                        ['shift', '在原稿基础上转向新的主题', '基于原稿素材重新立意，生成新的篇章结构'],
                      ] as const
                    ).map(([v, t, d]) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setRefDirection(v)}
                        className={cn(
                          'w-full text-left rounded-lg border px-4 py-3 transition-colors cursor-pointer',
                          refDirection === v ? 'border-primary bg-primary/[0.035]' : 'hover:bg-accent/60'
                        )}
                      >
                        <div className="flex items-center gap-2 text-sm font-medium">
                          <span
                            className={cn(
                              'w-3.5 h-3.5 rounded-full border-2 flex items-center justify-center shrink-0',
                              refDirection === v ? 'border-primary' : 'border-muted-foreground/45'
                            )}
                          >
                            {refDirection === v && <span className="w-1.5 h-1.5 rounded-full bg-primary" />}
                          </span>
                          <span>{t}</span>
                        </div>
                        <div className="text-xs text-muted-foreground mt-1 pl-5">{d}</div>
                      </button>
                    ))}
                  </div>
                  {refDirection === 'shift' && (
                    <div className="mt-3">
                      <label htmlFor="shift-theme" className="text-xs font-medium block mb-1.5 text-foreground/85">
                        新主题方向说明
                      </label>
                      <textarea
                        id="shift-theme"
                        value={shiftTheme}
                        onChange={(e) => setShiftTheme(e.target.value)}
                        rows={2}
                        placeholder="请输入希望转向的新主题，例如：从城市变迁转向老城手艺人的代际传承"
                        className="w-full rounded-md border bg-background px-3 py-2 text-sm leading-relaxed outline-none focus:border-primary resize-none"
                      />
                    </div>
                  )}
                </div>
                <div>
                  <div className="text-sm font-medium mb-2.5">已关联素材</div>
                  <div className="rounded-lg border border-dashed border-foreground/25 p-5 text-center space-y-1.5">
                    <BookUp className="w-6 h-6 text-muted-foreground mx-auto" />
                    <div className="text-sm font-medium">已自动关联素材库 {materialPool.length} 篇稿件</div>
                    <div className="text-xs text-muted-foreground">
                      AI 将结合素材标题与体裁方向实时生成全书目录大纲
                    </div>
                  </div>
                </div>
              </div>
            )}

            {mode === 'outline' && (
              <>
                <label htmlFor="outline-paste" className="text-sm font-medium block mb-2">大纲目录</label>
                <textarea
                  id="outline-paste"
                  value={pastedOutline}
                  onChange={(e) => setPastedOutline(e.target.value)}
                  rows={4}
                  placeholder={'粘贴或输入已有大纲，例如：\n第一章 巷陌光阴\n  1.1 观前街的清晨\n  1.2 平江路记事'}
                  className="w-full rounded-md border bg-background px-3.5 py-2.5 text-sm leading-relaxed outline-none focus:border-primary resize-none"
                />
              </>
            )}

            <div className="mt-5 pt-4 border-t flex flex-wrap items-center gap-3">
              <Button className="gap-2" onClick={generate}>
                <Sparkles className="w-4 h-4" />
                <span>下一步：生成作品大纲</span>
                <ArrowRight className="w-4 h-4 m-arrow" />
              </Button>
              <span className="text-xs text-muted-foreground">
                大纲生成后可调整章节顺序与各章编纂方式
              </span>
            </div>
          </div>
        </>
      )}

      {wizardStep === 2 && (
        <>
          <div className="flex items-center gap-2 mb-3.5 flex-wrap">
            <ListTree className="w-4 h-4 text-primary" />
            <span className="font-medium text-sm">目录与篇目归属</span>
            <Badge variant="secondary" className="text-xs font-normal">AI 已生成 · 可调序与设方式</Badge>
            <button
              onClick={() => onWizardStepChange(1)}
              className="ml-auto text-xs text-primary hover:underline cursor-pointer"
            >
              返回上一步修改要求
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
            <div className="lg:col-span-3 space-y-3">
              {orderedChapters.map((ch, idx) => {
                const arts = materialPool.filter((m) => m.chapterId === ch.id)
                const chWords = draft ? arts.reduce((sum, a) => sum + a.words, 0) : ch.words
                const cm = chapterModes[ch.id] ?? 'assist'
                return (
                  <div key={ch.id} className="bg-card border rounded-xl p-4">
                    <div className="flex items-center gap-2 flex-wrap mb-2">
                      <div className="flex flex-col gap-0.5 mr-0.5">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveChapter(idx, -1)}
                          aria-label={`上移 ${ch.title}`}
                          className="p-0.5 rounded hover:bg-accent text-muted-foreground hover:text-foreground disabled:opacity-25 cursor-pointer"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === orderedChapters.length - 1}
                          onClick={() => moveChapter(idx, 1)}
                          aria-label={`下移 ${ch.title}`}
                          className="p-0.5 rounded hover:bg-accent text-muted-foreground hover:text-foreground disabled:opacity-25 cursor-pointer"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                      </div>
                      <span className="font-serif-cn text-primary font-bold text-sm">{ch.no}</span>
                      <span className="font-serif-cn font-bold text-base">{ch.title}</span>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {arts.length} 篇{chWords > 0 ? ` · ${chWords} 字` : ''}
                      </span>

                      <select
                        value={cm}
                        onChange={(e) => onModeChange(ch.id, e.target.value as ComposeMode)}
                        title={composeModeMeta[cm].desc}
                        aria-label={`${ch.no} 编纂方式`}
                        className="ml-auto text-xs rounded-md border bg-background px-2.5 py-1.5 outline-none cursor-pointer hover:border-foreground/30"
                      >
                        {(Object.keys(composeModeMeta) as ComposeMode[]).map((k) => (
                          <option key={k} value={k}>{composeModeMeta[k].name}</option>
                        ))}
                      </select>

                      <button
                        onClick={() => onEnterCompose(ch.id)}
                        className="text-xs text-primary font-medium hover:underline inline-flex items-center gap-0.5 shrink-0 cursor-pointer"
                      >
                        去编纂<ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {ch.intro && (
                      <p className="pl-7 text-xs text-muted-foreground leading-relaxed mb-2">
                        {ch.intro}
                      </p>
                    )}

                    {arts.length > 0 ? (
                      <div className="pl-7 space-y-0.5">
                        {arts.map((a, i) => (
                          <div
                            key={a.id}
                            className="flex items-center gap-2 text-sm text-foreground/80 py-1.5 border-b border-dashed last:border-0"
                          >
                            <span className="text-xs text-muted-foreground w-4 tabular-nums">{i + 1}.</span>
                            <span className="truncate">{a.title}</span>
                            <span className="text-xs text-muted-foreground ml-auto tabular-nums shrink-0">
                              {a.date.slice(0, 4)}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : ch.plannedSections && ch.plannedSections.length > 0 ? (
                      <div className="pl-7 space-y-0.5">
                        {ch.plannedSections.map((sec, i) => (
                          <div
                            key={i}
                            className="flex items-center gap-2 text-sm text-foreground/85 py-1.5 border-b border-dashed last:border-0"
                          >
                            <span className="text-xs text-muted-foreground w-4 tabular-nums">{i + 1}.</span>
                            <span className="truncate">{sec}</span>
                            <Badge variant="outline" className="ml-auto text-[10px] font-normal shrink-0">
                              AI 拟定篇目
                            </Badge>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="pl-7 text-xs text-muted-foreground py-1">
                        暂未归属具体稿件，进入编纂后可直接撰写或由 AI 起草
                      </div>
                    )}
                  </div>
                )
              })}

              {extras.map((ex) => (
                <div key={ex.id} className="bg-card border border-dashed rounded-xl px-4 py-3 flex items-center gap-2.5">
                  <span className="font-serif-cn text-primary font-bold text-sm">{ex.no}</span>
                  <span className="font-serif-cn font-bold text-sm">{ex.title}</span>
                  <Badge variant="secondary" className="text-xs font-normal">辅助创作 · 占位</Badge>
                  <button
                    type="button"
                    onClick={() => {
                      setExtras((prev) => prev.filter((item) => item.id !== ex.id))
                      showToast(`已移除「${ex.no}」占位章节`)
                    }}
                    aria-label={`移除 ${ex.no}`}
                    className="ml-auto p-1.5 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}

              <button
                type="button"
                onClick={addExtraSection}
                className="w-full rounded-xl border border-dashed border-foreground/25 py-3 text-sm text-muted-foreground hover:bg-accent hover:text-foreground transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" />添加章节（前言 / 后记）
              </button>
            </div>

            <div className="lg:col-span-2 space-y-4">
              <div className="rounded-xl border bg-card p-5">
                <div className="flex items-center gap-2 mb-3">
                  <Sparkles className="w-4 h-4 text-primary" />
                  <span className="font-serif-cn font-bold text-sm">AI 编排说明</span>
                </div>
                <p className="text-sm text-foreground/85 leading-relaxed">
                  {outlineSummary
                    ? outlineSummary
                    : `已将 ${materialPool.filter((m) => m.chapterId).length} 篇已归属稿件组织为 ${orderedChapters.length} 章，按时间与主题线索递进排列。`}
                </p>
                <p className="text-xs text-muted-foreground mt-3 pt-3 border-t leading-relaxed">
                  各章编纂方式：
                  {(Object.keys(composeModeMeta) as ComposeMode[])
                    .map((k) => {
                      const n = Object.values(chapterModes).filter((m) => m === k).length
                      return n ? `${composeModeMeta[k].name} ${n} 章` : null
                    })
                    .filter(Boolean)
                    .join(' · ')}
                  ，可逐章调整；章节编纂页将按此方式提供对应能力。
                </p>
              </div>

              <div className="rounded-xl border border-amber-300/80 bg-amber-50/70 p-5">
                <div className="flex items-center gap-2 mb-2.5">
                  <Lightbulb className="w-4 h-4 text-amber-700" />
                  <span className="font-serif-cn font-bold text-sm text-amber-950">缺项与建议</span>
                </div>
                <ul className="text-sm text-amber-900/90 space-y-2 leading-relaxed list-disc pl-4">
                  {(outlineSuggestions.length
                    ? outlineSuggestions
                    : [
                        '建议核对各章篇目体量是否均衡，可随时调序',
                        '重复或修订稿件可在素材整理页归入回收站，保留定稿',
                        '建议保留“前言 / 后记”，说明稿件跨度与整理原则',
                      ]
                  ).map((tip, i) => (
                    <li key={i}>{tip}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </>
      )}

      <Modal
        open={modal !== 'closed'}
        onClose={() => { if (modal !== 'generating') setModal('closed') }}
        title="作品大纲"
        width={740}
        dismissible={modal !== 'generating'}
        bodyClassName="px-6 py-4"
        footer={
          <>
            {showSaveAsNewOption ? (
              <label className="text-xs text-foreground/85 mr-auto inline-flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={saveAsNewWork}
                  onChange={(e) => setSaveAsNewWork(e.target.checked)}
                  className="accent-primary rounded"
                />
                <span>另存为新作品（保留原《{workTitle}》）</span>
              </label>
            ) : (
              <span className="text-xs text-muted-foreground mr-auto">
                可随时停止或下载留档，确认后自动写入目录树
              </span>
            )}
            <Button variant="outline" size="sm" className="gap-1.5" disabled={modal === 'generating'} onClick={downloadOutline}>
              <Download className="w-3.5 h-3.5" />下载大纲
            </Button>
            {modal === 'generating' ? (
              <Button variant="outline" size="sm" className="gap-1.5" onClick={stop}>
                <Square className="w-3.5 h-3.5" />生成中，点击停止
              </Button>
            ) : (
              <Button size="sm" className="gap-1.5" disabled={applying} onClick={() => void finishGeneration()}>
                <PlayCircle className="w-3.5 h-3.5" />
                {applying ? '正在写入目录结构…' : '完成，确认目录与篇目归属'}
              </Button>
            )}
          </>
        }
      >
        <div className="flex items-center justify-between gap-3 mb-3">
          <span className="text-xs text-muted-foreground">
            {modal === 'generating' ? '正在结合素材脉络流式生成全书大纲…' : '大纲已生成，可下载留档或继续确认目录与篇目归属'}
          </span>
          <span className="text-xs text-primary font-medium tabular-nums">{streamPct}%</span>
        </div>
        <div className="h-1 rounded-full bg-secondary overflow-hidden mb-4">
          <div className="h-full bg-primary transition-all duration-150" style={{ width: `${streamPct}%` }} />
        </div>
        <pre className="whitespace-pre-wrap font-serif-cn font-normal text-sm leading-7 text-foreground/90 bg-background/70 border rounded-lg p-4 max-h-[380px] overflow-y-auto scrollbar-thin">
          {streamed}
          {modal === 'generating' && (
            <span className="inline-block w-1.5 h-4 bg-primary align-middle animate-pulse ml-0.5" />
          )}
        </pre>
      </Modal>
    </div>
  )
}
