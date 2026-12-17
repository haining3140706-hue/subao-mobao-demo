import { useEffect, useRef, useState } from 'react'
import {
  Play, Pause, RefreshCw, FileText, Smartphone, QrCode,
  Check, X, Loader2, Copy, ExternalLink, CircleDashed,
  Package, Download, Eye, CheckCircle2, Lock,
} from 'lucide-react'
import { assetUrl } from '@/lib/asset'
import { countWords, useDemo } from '@/store/demo'
import Modal from '@/components/Modal'
import { CoverTitle } from '@/components/CoverTitle'
import { buildAnnotatedManuscript } from '@/lib/annotatedDoc'
import { buildDeliverables, buildManifest, downloadText, makeCtx } from '@/lib/deliverables'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const voiceOptions = [
  { id: 'warm-male', label: '醇厚讲述 · 男声' },
  { id: 'gentle-female', label: '吴语温润 · 女声' },
  { id: 'news-anchor', label: '新闻播报 · 专业音色' },
]

const deliverableIcons = [FileText, Smartphone, Play, FileText]

function DeterministicQr({ text }: { text: string }) {
  const cells: boolean[] = []
  let seed = 42
  for (let i = 0; i < text.length; i++) {
    seed = (seed * 31 + text.charCodeAt(i)) % 2147483647
  }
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
    backendConnected, workTitle, workAuthor, workAuthorRole,
    chaptersList, coversList, content, cover, setCover,
    generatingCovers, regenerateCovers, regenIllustration, regenAllIllustrations,
    voicePreset, setVoicePreset,
    audioState, audioUrls, audioDurations, regenAudio, readyAllAudio,
    pdfConfirmedAt, confirmPdf, errata, draft, materialPool, recycled,
    uploads, completion, shareCode, hasSharePin, updateSharePin,
    bookHtmlDownloadUrl, annotatedHtmlDownloadUrl, bundleDownloadUrl,
    showToast,
  } = useDemo()

  const [playing, setPlaying] = useState<string | null>(null)
  const [playTick, setPlayTick] = useState(0)
  const [playDuration, setPlayDuration] = useState(0)
  const [regenerating, setRegenerating] = useState<string | null>(null)
  const [illBusyId, setIllBusyId] = useState<string | null>(null)
  const [illBatchBusy, setIllBatchBusy] = useState(false)
  const [batchBusy, setBatchBusy] = useState(false)
  const [pdfOpen, setPdfOpen] = useState(false)
  const [qrOpen, setQrOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [pinDraft, setPinDraft] = useState('')
  const audioRef = useRef<HTMLAudioElement | null>(null)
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

  // 无真实音频 URL 时的演示播放计时
  const playingUrl = playing ? audioUrls[playing] : ''
  useEffect(() => {
    if (!playing || playingUrl) return
    const id = setInterval(() => setPlayTick((t) => (t + 1) % 60), 1000)
    return () => clearInterval(id)
  }, [playing, playingUrl])

  // 切换播放真实音频
  useEffect(() => {
    const el = audioRef.current
    if (!el) return
    if (!playing || !playingUrl) {
      el.pause()
      return
    }
    el.src = playingUrl
    el.currentTime = 0
    void el.play().catch(() => {})
  }, [playing, playingUrl])

  const readyCount = chaptersList.filter((c) => audioState[c.id] === 'ready').length
  const activeArticles =
    materialPool.filter((m) => !recycled.includes(m.id)).length +
    uploads.filter((u) => u.status === 'done').length

  const ctx = makeCtx({
    title: workTitle,
    draft,
    articles: activeArticles,
    errata,
    pdfConfirmedAt,
    audioState,
    chaptersList,
    audioDurations,
  })
  const rows = buildDeliverables(ctx)

  const voiceLabel = voiceOptions.find((v) => v.id === voicePreset)?.label ?? voiceOptions[0].label

  const shareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}#/share/${shareCode}`
      : `https://demo.subao-mobao.cn/#/share/${shareCode}`

  const downloadRow = (name: string) => {
    if (name === '审校批注稿') {
      if (annotatedHtmlDownloadUrl) {
        const a = document.createElement('a')
        a.href = annotatedHtmlDownloadUrl
        a.download = `《${workTitle}》审校批注稿.html`
        a.click()
        showToast(`《${workTitle}》审校批注稿（HTML）已开始下载`)
        return
      }
      const html = buildAnnotatedManuscript({
        title: workTitle,
        author: workAuthor,
        authorRole: workAuthorRole,
        content,
        chapters: chaptersList.map((c) => ({ id: c.id, no: c.no, title: c.title })),
        errata,
      })
      downloadText(`《${workTitle}》审校批注稿.html`, html, 'text/html;charset=utf-8')
      showToast(`《${workTitle}》审校批注稿（HTML）已开始下载`)
      return
    }
    if (name === 'PDF 图文作品' && bookHtmlDownloadUrl) {
      const a = document.createElement('a')
      a.href = bookHtmlDownloadUrl
      a.download = `《${workTitle}》图文成书排版稿.html`
      a.click()
      showToast(`已导出成书排版稿（浏览器打开可一键打印另存 PDF）`)
      return
    }
    if (name === '章节有声读物' && bundleDownloadUrl) {
      const a = document.createElement('a')
      a.href = bundleDownloadUrl
      a.download = `《${workTitle}》成果交付包.zip`
      a.click()
      showToast(`正在打包下载含全部章节音频的成果包（ZIP）`)
      return
    }
    downloadText(`《${workTitle}》- ${name}.txt`, buildManifest(ctx))
    showToast(`「${name}」已开始下载`)
  }

  const regen = (id: string) => {
    if (playing === id) setPlaying(null)
    setRegenerating(id)
    void regenAudio(id).finally(() => {
      setRegenerating((curr) => (curr === id ? null : curr))
    })
  }

  const totalBookWords = chaptersList.reduce((sum, c) => sum + countWords(content[c.id] ?? ''), 0)
  const estimatedPdfPages = Math.max(
    chaptersList.length + 2,
    Math.round(totalBookWords / 650) + chaptersList.length + 2
  )
  const firstChapterPreviewText = (content[chaptersList[0]?.id ?? ''] ?? '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  const copyShareLink = () => {
    void navigator.clipboard?.writeText(shareUrl)
    setCopied(true)
    showToast('真实 H5 分享链接已复制到剪贴板')
    schedule(() => setCopied(false), 1800)
  }

  const authorSeal = (workAuthor || '沈').slice(0, 1)

  return (
    <div className="m-enter">
      <audio
        ref={audioRef}
        onLoadedMetadata={(e) => setPlayDuration(e.currentTarget.duration || 0)}
        onTimeUpdate={(e) => setPlayTick(Math.floor(e.currentTarget.currentTime))}
        onEnded={() => {
          setPlaying(null)
          setPlayTick(0)
        }}
      />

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
            <Button
              variant="outline"
              size="sm"
              className="h-7 text-xs gap-1"
              onClick={() => void regenerateCovers()}
              disabled={generatingCovers}
            >
              {generatingCovers ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
              <span>{generatingCovers ? '生成中…' : '重新生成候选'}</span>
            </Button>
          </div>

          <div className={cn('grid grid-cols-3 gap-3.5 transition-opacity', generatingCovers && 'opacity-45 pointer-events-none')}>
            {coversList.map((c) => {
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
                      key={c.img}
                      src={c.img}
                      alt={c.name}
                      className="m-zoom-img absolute inset-0 w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-black/20" />
                    <CoverTitle title={workTitle} size="sm" />
                    <span className="absolute bottom-2 right-2 w-5 h-5 rounded-[3px] bg-primary text-primary-foreground text-[10px] font-serif-cn flex items-center justify-center z-10 border border-white/20">
                      {authorSeal}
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
              ? `已选定「${coversList.find((c) => c.id === cover)?.name ?? cover}」· 封面选用记录已留存`
              : '尚未选定封面，请点击上方任一候选方案'}
          </p>
        </section>

        <section>
          <div className="flex items-center justify-between mb-3 gap-2">
            <h3 className="font-serif-cn font-bold flex items-center gap-2 text-base">
              <span>章节语义配图</span>
              <Badge variant="secondary" className="text-xs font-normal">已标识 AI 插画</Badge>
            </h3>
            <Button
              variant="outline"
              size="sm"
              className="h-7 text-xs gap-1"
              disabled={illBatchBusy || illBusyId !== null}
              onClick={() => {
                setIllBatchBusy(true)
                void regenAllIllustrations().finally(() => setIllBatchBusy(false))
              }}
            >
              {illBatchBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
              <span>{illBatchBusy ? '批量绘制中…' : '一键生成全部配图'}</span>
            </Button>
          </div>
          <div className={cn('grid grid-cols-3 sm:grid-cols-5 gap-3 transition-opacity', illBatchBusy && 'opacity-60 pointer-events-none')}>
            {chaptersList.map((ch) => {
              const busy = illBusyId === ch.id || illBatchBusy
              return (
                <div key={ch.id} className="m-zoom text-center group">
                  <div className="aspect-square rounded-lg border overflow-hidden mb-1.5 relative bg-secondary">
                    <img
                      key={ch.illustrationImg || ch.id}
                      src={ch.illustrationImg || assetUrl('images/ill-canal.jpg')}
                      alt={ch.illustration || ch.title}
                      className="m-zoom-img absolute inset-0 w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setIllBusyId(ch.id)
                        void regenIllustration(ch.id).finally(() => setIllBusyId(null))
                      }}
                      className={cn(
                        'absolute inset-0 bg-black/50 transition-opacity flex items-center justify-center cursor-pointer',
                        busy ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100'
                      )}
                    >
                      <span className="text-white text-xs inline-flex items-center gap-1">
                        {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
                        {busy ? '绘制中' : '重绘'}
                      </span>
                    </button>
                  </div>
                  <div className="text-xs font-medium truncate">{ch.illustration || ch.title}</div>
                  <div className="text-xs text-muted-foreground">{ch.no}</div>
                </div>
              )
            })}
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
              variant={readyCount === chaptersList.length ? 'secondary' : 'outline'}
              className={cn(
                'text-xs font-normal tabular-nums',
                readyCount < chaptersList.length && 'border-amber-300 text-amber-800 bg-amber-50/70'
              )}
            >
              已完成 {readyCount}/{chaptersList.length} 章
            </Badge>
          </h3>

          <div className="flex items-center gap-3 flex-wrap">
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs gap-1.5"
              disabled={batchBusy || readyCount === chaptersList.length}
              onClick={() => {
                setBatchBusy(true)
                void readyAllAudio().finally(() => setBatchBusy(false))
              }}
            >
              {batchBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              <span>{batchBusy ? '合成中…' : readyCount === chaptersList.length ? '音频已就绪' : '生成全部音频'}</span>
            </Button>

            <label className="flex items-center gap-2 text-xs">
              <span className="text-muted-foreground">合成音色</span>
              <select
                value={voicePreset}
                onChange={(e) => {
                  setVoicePreset(e.target.value)
                  const lbl = voiceOptions.find((v) => v.id === e.target.value)?.label ?? e.target.value
                  showToast(`音色已切换为「${lbl}」，重新生成后生效`, 'info')
                }}
                className="rounded-md border bg-card px-2.5 py-1.5 text-xs outline-none cursor-pointer"
              >
                {voiceOptions.map((v) => (
                  <option key={v.id} value={v.id}>{v.label}</option>
                ))}
              </select>
            </label>
          </div>
        </div>

        <div className="bg-card border rounded-xl divide-y">
          {chaptersList.map((ch) => {
            const st = audioState[ch.id]
            const isPlaying = playing === ch.id
            const dur = audioDurations[ch.id] || ch.audio?.duration || '00:00'
            return (
              <div key={ch.id} className="flex items-center gap-4 px-5 py-3.5">
                <button
                  type="button"
                  onClick={() => {
                    setPlayTick(0)
                    setPlayDuration(0)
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
                  <div className="text-xs text-muted-foreground">
                    合成音色「{voiceLabel}」{audioUrls[ch.id] ? ' · 真实语音已就绪' : ''}
                  </div>
                </div>

                <div className="ml-auto flex items-center gap-3 shrink-0">
                  {regenerating === ch.id ? (
                    <span className="text-xs text-muted-foreground w-40 text-right inline-flex items-center justify-end gap-1.5">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />语音合成中…
                    </span>
                  ) : isPlaying ? (
                    <div className="flex items-center gap-2.5 w-40 justify-end">
                      <div className="flex-1 h-1.5 rounded-full bg-secondary overflow-hidden">
                        <div
                          className="h-full bg-primary rounded-full transition-all duration-300"
                          style={{
                            width: `${
                              playDuration > 0
                                ? Math.min(100, Math.max(6, Math.round((playTick / playDuration) * 100)))
                                : Math.min(95, 18 + playTick * 2)
                            }%`,
                          }}
                        />
                      </div>
                      <span className="text-xs text-primary tabular-nums">
                        {String(Math.floor(playTick / 60)).padStart(2, '0')}:{String(playTick % 60).padStart(2, '0')}
                      </span>
                    </div>
                  ) : (
                    <span className={cn('text-xs w-40 text-right tabular-nums', st === 'ready' ? 'text-muted-foreground' : 'text-amber-800')}>
                      {st === 'ready' ? `时长 ${dur}` : '未生成，点右侧生成'}
                    </span>
                  )}

                  <button
                    type="button"
                    className="w-8 h-8 rounded-md hover:bg-accent flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors disabled:opacity-40 cursor-pointer"
                    title="生成/重新合成章节音频"
                    aria-label={`重新生成 ${ch.title} 音频`}
                    disabled={regenerating === ch.id || batchBusy}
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
              <div className="text-xs text-muted-foreground mt-0.5">
                {hasSharePin ? '已启用访问密码 · 二维码受控分享' : '图文 + 有声融合 · 独立链接与二维码分享'}
              </div>
            </div>
            <div className="ml-auto flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setQrOpen(true)}
                title="查看分享二维码"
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
          <span className="ml-auto text-xs text-muted-foreground">可通过底部「打包下载全部成果」统一导出 ZIP</span>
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
            ? '清单已齐备，点击底部「打包下载全部成果」即可导出包含图文排版稿、审校批注稿、封面插画与章节 MP3 的完整 ZIP 包。'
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
            {bookHtmlDownloadUrl && (
              <Button
                size="sm"
                variant="outline"
                className="bg-transparent text-white/90 border-white/25 hover:bg-white/10 hover:text-white gap-1.5"
                onClick={() => downloadRow('PDF 图文作品')}
              >
                <Download className="w-3.5 h-3.5" />导出排版稿
              </Button>
            )}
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
            《{workTitle}》PDF 图文作品 · 约 {estimatedPdfPages} 页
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
          <div className="w-64 shrink-0 aspect-[3/4.2] rounded shadow-xl relative overflow-hidden flex flex-col items-center justify-center bg-[#26211b]">
            <img
              src={coversList.find((c) => c.id === cover)?.img ?? coversList[0]?.img}
              alt={`《${workTitle}》封面`}
              className="absolute inset-0 w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-black/15 to-black/25" />
            <CoverTitle title={workTitle} size="lg" />
            <span className="mt-5 text-white/90 text-xs font-serif-cn relative drop-shadow">{workAuthor} 著</span>
          </div>

          <div className="w-64 shrink-0 aspect-[3/4.2] rounded shadow-xl bg-[#fdfaf3] text-[#26211b] p-6 overflow-hidden">
            <div className="font-serif-cn font-bold text-sm mb-1">
              {chaptersList[0]?.no ?? '第一章'} {chaptersList[0]?.title ?? ''}
            </div>
            <div className="text-xs text-[#7c715e] mb-3 truncate">{chaptersList[0]?.intro}</div>
            <img
              src={chaptersList[0]?.illustrationImg || assetUrl('images/ill-canal.jpg')}
              alt="章节配图"
              className="h-24 w-full object-cover rounded mb-3"
            />
            {firstChapterPreviewText ? (
              <p className="text-[11px] leading-[1.8] text-[#3a332a] font-serif-cn font-normal line-clamp-6">
                {firstChapterPreviewText.slice(0, 180)}
              </p>
            ) : (
              [92, 100, 100, 96, 88, 62].map((w, i) => (
                <div key={i} className="h-1.5 rounded-full bg-[#e3dac6] mb-2" style={{ width: `${w}%` }} />
              ))
            )}
            <div className="text-center text-xs text-[#7c715e] mt-3 tabular-nums">— 1 —</div>
          </div>
        </div>
      </Modal>

      {/* H5 分享与访问密码弹窗 */}
      <Modal
        open={qrOpen}
        onClose={() => setQrOpen(false)}
        title="H5 阅读分享入口"
        width={420}
        bodyClassName="px-6 py-5 flex flex-col items-center"
      >
        <DeterministicQr text={shareUrl} />
        <p className="mt-3 text-xs text-muted-foreground text-center break-all bg-secondary/60 px-3 py-2 rounded-md w-full">
          {shareUrl}
        </p>

        {backendConnected && (
          <div className="mt-4 w-full border-t pt-3.5 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-foreground">
              <Lock className="w-3.5 h-3.5 text-primary" />
              <span>受控访问密码（可选）</span>
              {hasSharePin && <Badge variant="secondary" className="text-[10px] ml-auto">已开启</Badge>}
            </div>
            <div className="flex gap-2">
              <input
                value={pinDraft}
                onChange={(e) => setPinDraft(e.target.value)}
                placeholder={hasSharePin ? '输入新密码或留空取消' : '设置 4-8 位访问密码'}
                className="flex-1 h-8 rounded-md border bg-background px-2.5 text-xs outline-none focus:border-primary"
              />
              <Button
                variant="outline"
                size="sm"
                className="h-8 text-xs shrink-0"
                onClick={() => {
                  void updateSharePin(pinDraft.trim() || null)
                  setPinDraft('')
                }}
              >
                {pinDraft.trim() ? '保存密码' : hasSharePin ? '取消密码' : '无密码公开'}
              </Button>
            </div>
          </div>
        )}

        <div className="mt-4 w-full flex gap-2">
          <Button variant="outline" size="sm" className="flex-1 gap-1.5" onClick={copyShareLink}>
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? '已复制' : '复制分享链接'}</span>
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
