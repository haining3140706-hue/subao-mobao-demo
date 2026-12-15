import { useEffect, useRef, useState } from 'react'
import {
  Play, Pause, RefreshCw, FileText, Smartphone, QrCode,
  Check, X, Loader2, Copy, ExternalLink, CircleDashed,
  Package, Download, Eye, CheckCircle2,
} from 'lucide-react'
import { chapters, coverCandidates, work, bookMeta } from '@/data/mock'
import { assetUrl } from '@/lib/asset'
import { useDemo } from '@/store/demo'
import Modal from '@/components/Modal'
import { buildAnnotatedManuscript } from '@/lib/annotatedDoc'
import { buildDeliverables, buildManifest, downloadText, makeCtx } from '@/lib/deliverables'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const voices = ['吴语软读 · 女声', '醇厚讲述 · 男声', '新闻播报 · 女声']
const deliverableIcons = [FileText, Smartphone, Play, FileText]

/** 确定性模拟二维码图案 */
function FakeQr() {
  const cells: boolean[] = []
  let seed = 42
  for (let i = 0; i < 21 * 21; i++) {
    seed = (seed * 1103515245 + 12345) % 2147483648
    cells.push(seed % 3 !== 0)
  }
  return (
    <div
      role="img"
      aria-label="H5 受控预览二维码"
      className="grid grid-cols-[repeat(21,1fr)] gap-0 w-40 h-40 bg-white p-2.5 rounded-lg border"
    >
      {cells.map((on, i) => (
        <div key={i} className={on ? 'bg-[#26211b]' : 'bg-white'} />
      ))}
    </div>
  )
}

export default function Produce({ onOpenReader }: { onOpenReader: () => void }) {
  const {
    workTitle, content, cover, setCover, audioState, regenAudio,
    readyAllAudio, pdfConfirmedAt, confirmPdf, errata, draft,
    uploads, completion, showToast,
  } = useDemo()

  const [order, setOrder] = useState(coverCandidates.map((c) => c.id))
  const [playing, setPlaying] = useState<string | null>(null)
  const [playTick, setPlayTick] = useState(0)
  const [voice, setVoice] = useState(voices[0])
  const [regenerating, setRegenerating] = useState<string | null>(null)
  const [batchBusy, setBatchBusy] = useState(false)
  const [pdfOpen, setPdfOpen] = useState(false)
  const [qrOpen, setQrOpen] = useState(false)
  const [coverBusy, setCoverBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const timers = useRef<Set<ReturnType<typeof setTimeout>>>(new Set())

  const schedule = (fn: () => void, ms: number) => {
    const id = setTimeout(() => {
      timers.current.delete(id)
      fn()
    }, ms)
    timers.current.add(id)
  }

  useEffect(() => {
    const activeTimers = timers.current
    return () => {
      activeTimers.forEach((id) => clearTimeout(id))
      activeTimers.clear()
    }
  }, [])

  useEffect(() => {
    if (!playing) return
    const id = setInterval(() => setPlayTick((t) => (t + 1) % 60), 1000)
    return () => clearInterval(id)
  }, [playing])

  const orderedCovers = order.map((id) => coverCandidates.find((c) => c.id === id)!)
  const readyCount = chapters.filter((c) => audioState[c.id] === 'ready').length

  const ctx = makeCtx({
    title: workTitle,
    draft,
    articles: draft ? uploads.filter((u) => u.status === 'done').length : work.stats.articles,
    errata,
    pdfConfirmedAt,
    audioState,
  })
  const rows = buildDeliverables(ctx)

  const downloadRow = (name: string) => {
    if (name === '审校批注稿') {
      const html = buildAnnotatedManuscript({
        title: workTitle,
        author: work.author,
        authorRole: work.authorRole,
        content,
        chapters: chapters.map((c) => ({ id: c.id, no: c.no, title: c.title })),
        errata,
      })
      downloadText(`《${workTitle}》审校批注稿.html`, html, 'text/html;charset=utf-8')
      showToast(`《${workTitle}》审校批注稿（HTML）已开始下载`)
      return
    }
    downloadText(`《${workTitle}》- ${name}.txt`, buildManifest(ctx))
    showToast(`「${name}」已开始下载`)
  }

  const regen = (id: string) => {
    if (playing === id) setPlaying(null)
    setRegenerating(id)
    regenAudio(id)
    schedule(() => {
      setRegenerating(null)
      showToast('章节音频已重新生成，可点击试听检查')
    }, 1900)
  }

  const regenCover = () => {
    setCoverBusy(true)
    schedule(() => {
      setCoverBusy(false)
      setOrder((o) => [...o.slice(1), o[0]])
      showToast('封面候选已刷新，请重新挑选（演示环境为同一组样张）', 'info')
    }, 1600)
  }

  const copyShareLink = () => {
    navigator.clipboard?.writeText('https://demo.subao-mobao.cn/r/jxshenzhou')
    setCopied(true)
    showToast('H5 预览链接已复制到剪贴板')
    schedule(() => setCopied(false), 1800)
  }

  return (
    <div className="m-enter">
      <div className="mb-6">
        <h2 className="font-serif-cn text-2xl font-bold tracking-tight">作品制作</h2>
        <p className="text-sm text-muted-foreground mt-1">
          封面配图、章节有声与 PDF / H5 各自独立生成，可逐项重制与核验，最终统一打包交付
        </p>
      </div>

      {/* 封面 + 章节配图 */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 mb-8">
        <section>
          <div className="flex items-center justify-between mb-3 gap-2">
            <h3 className="font-serif-cn font-bold flex items-center gap-2 text-base">
              <span>作品封面</span>
              <Badge variant="secondary" className="text-xs font-normal">AI 候选 · 人工选定</Badge>
            </h3>
            <Button variant="outline" size="sm" className="h-7 text-xs gap-1" onClick={regenCover} disabled={coverBusy}>
              {coverBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
              <span>重新生成候选</span>
            </Button>
          </div>

          <div className={cn('grid grid-cols-3 gap-3.5 transition-opacity', coverBusy && 'opacity-45 pointer-events-none')}>
            {orderedCovers.map((c) => {
              const selected = cover === c.id
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCover(c.id)}
                  className="m-zoom group text-left cursor-pointer"
                >
                  <div
                    className={cn(
                      'aspect-[3/4] rounded-lg border-2 overflow-hidden relative flex flex-col items-center justify-center transition-colors bg-[#26211b]',
                      selected ? 'border-primary shadow-md' : 'border-transparent group-hover:border-foreground/30'
                    )}
                  >
                    <img
                      src={c.img}
                      alt={c.name}
                      className="m-zoom-img absolute inset-0 w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-black/20" />
                    <span className="writing-vertical font-serif-cn text-base sm:text-lg font-bold relative text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.65)]">
                      {workTitle}
                    </span>
                    <span className="absolute bottom-2 right-2 w-5 h-5 rounded-[3px] bg-primary text-primary-foreground text-[10px] font-serif-cn flex items-center justify-center z-10 border border-white/20">
                      沈
                    </span>
                    {selected && (
                      <span className="absolute top-2 right-2 w-5 h-5 rounded-full bg-primary text-primary-foreground flex items-center justify-center z-10">
                        <Check className="w-3 h-3" strokeWidth={2.5} />
                      </span>
                    )}
                  </div>
                  <div className={cn('mt-2 text-xs font-medium', selected && 'text-primary')}>{c.name}</div>
                  <div className="text-xs text-muted-foreground">{c.desc}</div>
                </button>
              )
            })}
          </div>

          <p className={cn('mt-3 text-xs', cover ? 'text-muted-foreground' : 'text-amber-800')}>
            {cover
              ? `已选定「${coverCandidates.find((c) => c.id === cover)?.name}」· 封面选用记录已留存`
              : '尚未选定封面，请点击上方任一候选方案'}
          </p>
        </section>

        {/* 章节语义配图 */}
        <section>
          <h3 className="font-serif-cn font-bold mb-3 flex items-center gap-2 text-base">
            <span>章节语义配图</span>
            <Badge variant="secondary" className="text-xs font-normal">已标识 AI 插画</Badge>
          </h3>
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-3">
            {chapters.map((ch) => (
              <div key={ch.id} className="m-zoom text-center group">
                <div className="aspect-square rounded-lg border overflow-hidden mb-1.5 relative bg-secondary">
                  <img
                    src={ch.illustrationImg}
                    alt={ch.illustration}
                    className="m-zoom-img absolute inset-0 w-full h-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => showToast(`「${ch.illustration}」插图已重新生成 2 张候选`)}
                    className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity flex items-center justify-center cursor-pointer"
                  >
                    <span className="text-white text-xs inline-flex items-center gap-1">
                      <RefreshCw className="w-3 h-3" />重绘
                    </span>
                  </button>
                </div>
                <div className="text-xs font-medium truncate">{ch.illustration}</div>
                <div className="text-xs text-muted-foreground">{ch.no}</div>
              </div>
            ))}
          </div>
          <p className="mt-3.5 text-xs text-muted-foreground leading-relaxed rounded-lg bg-secondary/65 px-3.5 py-2.5">
            配图按章节语义生成并保留生成记录；纪实照片与 AI 插画在正式交付物中分别标注，避免将虚构画面作为新闻事实证据。
          </p>
        </section>
      </div>

      {/* 章节有声读物 */}
      <section className="mb-8">
        <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
          <h3 className="font-serif-cn font-bold flex items-center gap-2 text-base">
            <span>章节有声读物</span>
            <Badge
              variant={readyCount === chapters.length ? 'secondary' : 'outline'}
              className={cn(
                'text-xs font-normal tabular-nums',
                readyCount < chapters.length && 'border-amber-300 text-amber-800 bg-amber-50/70'
              )}
            >
              已完成 {readyCount}/{chapters.length} 章
            </Badge>
          </h3>

          <div className="flex items-center gap-3 flex-wrap">
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs gap-1.5"
              disabled={batchBusy || readyCount === chapters.length}
              onClick={() => {
                setBatchBusy(true)
                readyAllAudio()
                schedule(() => {
                  setBatchBusy(false)
                  showToast(`已按音色「${voice}」生成全部章节音频，可逐章试听`)
                }, 1900)
              }}
            >
              {batchBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              <span>{batchBusy ? '生成中…' : readyCount === chapters.length ? '音频已就绪' : '生成全部音频'}</span>
            </Button>

            <label className="flex items-center gap-2 text-xs">
              <span className="text-muted-foreground">合成音色</span>
              <select
                value={voice}
                onChange={(e) => {
                  setVoice(e.target.value)
                  showToast(`音色已切换为「${e.target.value}」，重新生成后生效`, 'info')
                }}
                className="rounded-md border bg-card px-2.5 py-1.5 text-xs outline-none cursor-pointer"
              >
                {voices.map((v) => <option key={v}>{v}</option>)}
              </select>
            </label>
          </div>
        </div>

        <div className="bg-card border rounded-xl divide-y">
          {chapters.map((ch) => {
            const st = audioState[ch.id]
            const isPlaying = playing === ch.id
            return (
              <div key={ch.id} className="flex items-center gap-4 px-5 py-3.5">
                <button
                  type="button"
                  onClick={() => {
                    setPlayTick(0)
                    setPlaying(isPlaying ? null : ch.id)
                  }}
                  disabled={st !== 'ready'}
                  className={cn(
                    'w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed',
                    st === 'ready'
                      ? isPlaying
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-primary/10 text-primary hover:bg-primary hover:text-primary-foreground'
                      : 'bg-secondary text-muted-foreground'
                  )}
                  aria-label={isPlaying ? `暂停试听 ${ch.title}` : `试听 ${ch.title}`}
                >
                  {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
                </button>

                <div className="min-w-0">
                  <div className="text-sm font-medium truncate flex items-center gap-2">
                    <span>{ch.no} · {ch.title}</span>
                    {isPlaying && (
                      <span className="inline-flex items-end gap-[2px] h-3" aria-hidden="true">
                        <span className="eq-bar w-[2px] h-full bg-primary rounded-full" />
                        <span className="eq-bar w-[2px] h-full bg-primary rounded-full [animation-delay:0.2s]" />
                        <span className="eq-bar w-[2px] h-full bg-primary rounded-full [animation-delay:0.4s]" />
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground">合成音色「{voice}」</div>
                </div>

                <div className="ml-auto flex items-center gap-3 shrink-0">
                  {regenerating === ch.id ? (
                    <span className="text-xs text-muted-foreground w-40 text-right inline-flex items-center justify-end gap-1.5">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />重新生成中…
                    </span>
                  ) : isPlaying ? (
                    <div className="flex items-center gap-2.5 w-40 justify-end">
                      <div className="flex-1 h-1.5 rounded-full bg-secondary overflow-hidden">
                        <div
                          className="h-full bg-primary rounded-full transition-all duration-300"
                          style={{ width: `${Math.min(95, 18 + playTick * 2)}%` }}
                        />
                      </div>
                      <span className="text-xs text-primary tabular-nums">
                        00:{String(playTick).padStart(2, '0')}
                      </span>
                    </div>
                  ) : (
                    <span className={cn('text-xs w-40 text-right tabular-nums', st === 'ready' ? 'text-muted-foreground' : 'text-amber-800')}>
                      {st === 'ready' ? `时长 ${ch.audio?.duration}` : '未生成，点右侧生成'}
                    </span>
                  )}

                  <button
                    type="button"
                    className="w-8 h-8 rounded-md hover:bg-accent flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors disabled:opacity-40 cursor-pointer"
                    title="重新生成"
                    aria-label={`重新生成 ${ch.title} 音频`}
                    disabled={regenerating === ch.id}
                    onClick={() => regen(ch.id)}
                  >
                    <RefreshCw className={cn('w-3.5 h-3.5', regenerating === ch.id && 'animate-spin')} />
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      </section>

      {/* 数字成果生成 */}
      <section className="mb-8">
        <h3 className="font-serif-cn font-bold mb-3 text-base">数字成果生成</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-card border rounded-xl p-5 flex items-center gap-4">
            <div className="w-11 h-11 rounded-lg bg-primary/[0.08] flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5 text-primary" />
            </div>
            <div className="min-w-0">
              <div className="font-medium text-sm">PDF 图文作品</div>
              <div className="text-xs text-muted-foreground mt-0.5 tabular-nums">
                {pdfConfirmedAt ? (
                  <span className="text-emerald-700">已确认 · {pdfConfirmedAt}</span>
                ) : (
                  '静态图文 · 待确认版本'
                )}
              </div>
            </div>
            <Button variant="outline" size="sm" className="ml-auto shrink-0" onClick={() => setPdfOpen(true)}>
              预览 PDF
            </Button>
          </div>

          <div className="bg-card border rounded-xl p-5 flex items-center gap-4">
            <div className="w-11 h-11 rounded-lg bg-primary/[0.08] flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5 text-primary" />
            </div>
            <div className="min-w-0">
              <div className="font-medium text-sm">H5 移动阅读作品</div>
              <div className="text-xs text-muted-foreground mt-0.5">图文 + 有声融合 · 二维码受控分享</div>
            </div>
            <div className="ml-auto flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setQrOpen(true)}
                title="查看二维码"
                aria-label="查看 H5 阅读二维码"
                className="p-1.5 rounded-md hover:bg-accent text-foreground/75 hover:text-foreground transition-colors cursor-pointer"
              >
                <QrCode className="w-7 h-7" />
              </button>
              <Button size="sm" onClick={onOpenReader}>打开预览</Button>
            </div>
          </div>
        </div>
        {!pdfConfirmedAt && (
          <p className="mt-2.5 text-xs text-amber-800 flex items-center gap-1.5">
            <CircleDashed className="w-3.5 h-3.5" />
            <span>PDF 版本尚未确认，交付清单中将标注「待确认版本」。</span>
          </p>
        )}
      </section>

      {/* 成果交付清单 */}
      <section>
        <div className="flex items-center gap-2 mb-3 flex-wrap">
          <Package className="w-4 h-4 text-primary" />
          <h3 className="font-serif-cn font-bold text-base">成果交付清单</h3>
          <Badge
            variant="outline"
            className={cn(
              'text-xs font-normal',
              completion.produce
                ? 'text-emerald-800 border-emerald-300 bg-emerald-50/70'
                : 'text-amber-800 border-amber-300 bg-amber-50/70'
            )}
          >
            {completion.produce ? '可交付' : '待完备'}
          </Badge>
          <span className="ml-auto text-xs text-muted-foreground">可通过底部「打包下载全部成果」统一导出</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {rows.map((item, i) => {
            const Icon = deliverableIcons[i] ?? FileText
            return (
              <div key={item.name} className="flex items-center gap-3.5 rounded-xl border bg-card px-4 py-3.5">
                <Icon className="w-4 h-4 text-muted-foreground shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-sm truncate">{item.name}</div>
                  <div className="text-xs text-muted-foreground tabular-nums">{item.meta}</div>
                  {item.state && (
                    <div className={cn('text-xs mt-0.5', item.ok ? 'text-emerald-700' : 'text-amber-800')}>
                      {item.state}
                    </div>
                  )}
                </div>
                <span className="ml-auto flex items-center gap-1.5 shrink-0">
                  {item.name.startsWith('H5') ? (
                    <button
                      type="button"
                      title="预览 H5"
                      aria-label="预览 H5 移动阅读作品"
                      onClick={onOpenReader}
                      className="p-1.5 rounded-md hover:bg-accent text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!item.ok}
                      title={item.ok ? `下载 ${item.name}` : '该项尚未就绪'}
                      aria-label={`下载 ${item.name}`}
                      onClick={() => downloadRow(item.name)}
                      className="p-1.5 rounded-md hover:bg-accent text-muted-foreground hover:text-foreground transition-colors disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                    </button>
                  )}
                  {item.ok ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  ) : (
                    <CircleDashed className="w-4 h-4 text-amber-700" />
                  )}
                </span>
              </div>
            )
          })}
        </div>

        <p className="mt-3 text-xs text-muted-foreground leading-relaxed">
          {completion.produce
            ? '清单已齐备，点击底部「打包下载全部成果」即可导出交付清单包。'
            : '补齐选定封面与全部章节有声后，底部打包交付按钮将自动启用。'}
        </p>
      </section>

      {/* PDF 预览弹窗 */}
      <Modal
        open={pdfOpen}
        onClose={() => setPdfOpen(false)}
        title="PDF 图文作品预览"
        width={880}
        bare
        bodyClassName="bg-[#34302b] text-white/90"
        footerClassName="bg-[#292521] border-white/10"
        footer={
          <>
            <Button
              size="sm"
              variant="outline"
              className="bg-transparent text-white/90 border-white/25 hover:bg-white/10 hover:text-white"
              onClick={() => setPdfOpen(false)}
            >
              关闭预览
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setPdfOpen(false)
                confirmPdf()
                showToast(
                  pdfConfirmedAt
                    ? 'PDF 版本已重新确认，交付清单时间已更新'
                    : 'PDF 已确认并加入成果交付清单'
                )
              }}
            >
              {pdfConfirmedAt ? '重新确认此版本' : '确认此版本'}
            </Button>
          </>
        }
      >
        <div className="flex items-center justify-between px-5 py-3 border-b border-white/10">
          <span className="text-sm flex items-center gap-2 tabular-nums">
            <FileText className="w-4 h-4" />
            《{workTitle}》PDF 图文作品 · 共 {bookMeta.pdfPages} 页
          </span>
          <button
            type="button"
            onClick={() => setPdfOpen(false)}
            className="p-1.5 rounded-md hover:bg-white/10 cursor-pointer"
            aria-label="关闭"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6 flex gap-6 justify-center flex-wrap">
          {/* 封面页 */}
          <div className="w-64 shrink-0 aspect-[3/4.2] rounded shadow-xl relative overflow-hidden flex flex-col items-center justify-center bg-[#26211b]">
            <img
              src={coverCandidates.find((c) => c.id === cover)?.img ?? coverCandidates[0].img}
              alt={`《${workTitle}》封面`}
              className="absolute inset-0 w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-black/15 to-black/25" />
            <span className="writing-vertical font-serif-cn text-2xl font-bold text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.65)] relative">
              {workTitle}
            </span>
            <span className="mt-6 text-white/90 text-xs font-serif-cn relative drop-shadow">{work.author} 著</span>
          </div>

          {/* 内文样页 */}
          <div className="w-64 shrink-0 aspect-[3/4.2] rounded shadow-xl bg-[#fdfaf3] text-[#26211b] p-6 overflow-hidden">
            <div className="font-serif-cn font-bold text-sm mb-1">第一章 巷陌光阴</div>
            <div className="text-xs text-[#7c715e] mb-3">平江路记事：一条古巷的三十年</div>
            <img src={assetUrl('images/ill-canal.jpg')} alt="水巷·晨" className="h-24 w-full object-cover rounded mb-3" />
            {[92, 100, 100, 96, 100, 88, 100, 62].map((w, i) => (
              <div key={i} className="h-1.5 rounded-full bg-[#e3dac6] mb-2" style={{ width: `${w}%` }} />
            ))}
            <div className="text-center text-xs text-[#7c715e] mt-4 tabular-nums">— 12 —</div>
          </div>
        </div>
      </Modal>

      {/* 二维码分享弹窗 */}
      <Modal
        open={qrOpen}
        onClose={() => setQrOpen(false)}
        title="H5 阅读入口"
        width={380}
        bodyClassName="px-6 py-5 flex flex-col items-center"
      >
        <FakeQr />
        <p className="mt-4 text-xs text-muted-foreground text-center leading-relaxed">
          受控预览入口 · 仅供作者与审核人员扫码检查
          <br />
          面向公众展示须由合规运营主体完成发布授权
        </p>
        <div className="mt-4 w-full flex gap-2">
          <Button variant="outline" size="sm" className="flex-1 gap-1.5" onClick={copyShareLink}>
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? '已复制' : '复制链接'}</span>
          </Button>
          <Button
            size="sm"
            className="flex-1 gap-1.5"
            onClick={() => {
              setQrOpen(false)
              onOpenReader()
            }}
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>打开预览</span>
          </Button>
        </div>
      </Modal>
    </div>
  )
}
