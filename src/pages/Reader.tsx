import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft, Play, Pause, ChevronRight, Headphones,
  ListOrdered, BookOpen, ChevronLeft, Type, Lock, Loader2,
} from 'lucide-react'
import { assetUrl } from '@/lib/asset'
import { articlesOfChapter } from '@/data/readerContent'
import { api } from '@/lib/api'
import { countWords, useDemo } from '@/store/demo'
import type { Chapter } from '@/types'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

interface Props {
  shareCode?: string
  chapter?: string
  onSelectChapter: (chapterId?: string) => void
  onBack: () => void
}

const fontSizes = [
  { id: 'sm', label: '小', cls: 'text-[14px] leading-7' },
  { id: 'md', label: '中', cls: 'text-[15.5px] leading-8' },
  { id: 'lg', label: '大', cls: 'text-[17px] leading-[1.95]' },
] as const

const parseSeconds = (mmss?: string) => {
  const [m, s] = (mmss ?? '01:00').split(':').map(Number)
  return (m || 0) * 60 + (s || 0)
}

const fmtSeconds = (sec: number) => {
  const safe = Math.max(0, Math.floor(sec))
  const m = Math.floor(safe / 60)
  const s = safe % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

function htmlToParas(html: string): string[] {
  const cleaned = html
    .replace(/<\/(p|h1|h2|h3|blockquote|div|li)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
  return cleaned
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean)
}

export default function Reader({ shareCode, chapter, onSelectChapter, onBack }: Props) {
  const {
    workTitle, workAuthor, workAuthorRole, workTheme,
    cover, coversList, chaptersList, content, audioState, audioUrls, audioDurations,
  } = useDemo()

  const [screen, setScreen] = useState<'cover' | 'toc'>('cover')
  const [articleId, setArticleId] = useState<string | null>(null)
  const [playing, setPlaying] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [realDuration, setRealDuration] = useState(0)
  const [fontIdx, setFontIdx] = useState(1)
  const audioRef = useRef<HTMLAudioElement | null>(null)

  // 对外公开分享态数据
  const [publicLoading, setPublicLoading] = useState(Boolean(shareCode))
  const [publicError, setPublicError] = useState('')
  const [requiresPin, setRequiresPin] = useState(false)
  const [pinInput, setPinInput] = useState('')
  const [publicData, setPublicData] = useState<{
    work: { title: string; author: string; authorRole: string; theme: string; coverUrl: string }
    chapters: Chapter[]
  } | null>(null)

  const loadPublic = async (code: string, pin?: string) => {
    setPublicLoading(true)
    setPublicError('')
    try {
      const res = await api.getPublicReader(code, pin)
      setPublicData(res)
      setRequiresPin(false)
    } catch (err) {
      const e = err as Error & { status?: number; payload?: { requiresPin?: boolean } }
      if (e.status === 403 && e.payload?.requiresPin) {
        setRequiresPin(true)
        setPublicError(pin ? e.message : '')
      } else {
        setPublicError(e.message || '无法加载分享作品')
      }
    } finally {
      setPublicLoading(false)
    }
  }

  useEffect(() => {
    if (!shareCode) return
    void loadPublic(shareCode)
  }, [shareCode])

  const effectiveTitle = shareCode ? (publicData?.work.title ?? '加载中…') : workTitle
  const effectiveAuthor = shareCode ? (publicData?.work.author ?? '') : workAuthor
  const effectiveRole = shareCode ? (publicData?.work.authorRole ?? '') : workAuthorRole
  const effectiveTheme = shareCode ? (publicData?.work.theme ?? '') : workTheme
  const effectiveCover = shareCode
    ? (publicData?.work.coverUrl || assetUrl('images/cover-red.jpg'))
    : (coversList.find((c) => c.id === cover)?.img ?? coversList[0]?.img ?? assetUrl('images/cover-red.jpg'))
  const effectiveChapters = shareCode ? (publicData?.chapters ?? []) : chaptersList

  const view = chapter ? 'read' : screen
  const chapterData = effectiveChapters.find((c) => c.id === chapter)
  const legacyArts = !shareCode && chapter ? articlesOfChapter(chapter) : []
  const chapterHtml = shareCode ? (chapterData?.contentHtml ?? '') : (content[chapter ?? ''] ?? chapterData?.contentHtml ?? '')
  const parasFromHtml = htmlToParas(chapterHtml)

  const arts =
    legacyArts.length > 0 && !shareCode && !chapter?.includes('_')
      ? legacyArts
      : chapterData
        ? [
            {
              id: chapterData.id,
              title: `${chapterData.no} · ${chapterData.title}`,
              date: `${countWords(chapterHtml)} 字`,
              source: effectiveTitle,
              paras: parasFromHtml.length ? parasFromHtml : [chapterData.intro || '本章正文正在整理中。'],
            },
          ]
        : []

  const activeIdx = Math.max(0, arts.findIndex((a) => a.id === articleId))
  const active = arts[activeIdx]
  const nextArticle = arts[activeIdx + 1]
  const nextChapter = chapterData
    ? effectiveChapters[effectiveChapters.findIndex((c) => c.id === chapterData.id) + 1]
    : undefined

  const currentAudioUrl = shareCode
    ? (chapterData?.audio?.url || '')
    : (audioUrls[chapterData?.id ?? ''] || chapterData?.audio?.url || '')
  const currentAudioDuration = shareCode
    ? (chapterData?.audio?.duration || '00:00')
    : (audioDurations[chapterData?.id ?? ''] || chapterData?.audio?.duration || '01:00')

  const totalSec = realDuration || parseSeconds(currentAudioDuration)
  const pct = totalSec > 0 ? Math.min(100, Math.round((elapsed / totalSec) * 100)) : 6

  // 真实音频或无音频时的演示播放计时
  useEffect(() => {
    if (currentAudioUrl) return
    if (!playing) return
    const timer = setInterval(() => {
      setElapsed((s) => (s + 1 >= Math.max(1, totalSec) ? 0 : s + 1))
    }, 1000)
    return () => clearInterval(timer)
  }, [playing, totalSec, currentAudioUrl])

  const togglePlay = () => {
    if (currentAudioUrl && audioRef.current) {
      if (playing) {
        audioRef.current.pause()
        setPlaying(false)
      } else {
        void audioRef.current.play().then(() => setPlaying(true)).catch(() => setPlaying(false))
      }
      return
    }
    setPlaying((p) => !p)
  }

  const goChapter = (id: string) => {
    audioRef.current?.pause()
    setArticleId(null)
    setPlaying(false)
    setElapsed(0)
    setRealDuration(0)
    onSelectChapter(id)
  }

  const totalWordsCount = effectiveChapters.reduce(
    (sum, c) => sum + (shareCode ? c.words : countWords(content[c.id] ?? '') || c.words),
    0
  )
  const wordsLabel = totalWordsCount >= 10000 ? `${(totalWordsCount / 10000).toFixed(1)}万字` : `${totalWordsCount}字`

  if (shareCode && publicLoading) {
    return (
      <div className="min-h-dvh paper-texture flex items-center justify-center">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin text-primary" />
          <span>正在打开数字作品…</span>
        </div>
      </div>
    )
  }

  if (shareCode && requiresPin) {
    return (
      <div className="min-h-dvh paper-texture flex items-center justify-center px-4">
        <div className="w-full max-w-sm rounded-xl border bg-card p-6 text-center space-y-4">
          <div className="w-11 h-11 rounded-full bg-primary/10 text-primary mx-auto flex items-center justify-center">
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-serif-cn text-lg font-bold">受控分享作品</h1>
            <p className="text-xs text-muted-foreground mt-1">请输入作者设置的访问密码以阅读本作品</p>
          </div>
          <input
            type="password"
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void loadPublic(shareCode, pinInput)}
            placeholder="请输入访问密码"
            className="w-full h-10 rounded-md border bg-background px-3 text-sm text-center outline-none focus:border-primary"
          />
          {publicError && <p className="text-xs text-destructive">{publicError}</p>}
          <Button className="w-full" onClick={() => void loadPublic(shareCode, pinInput)}>
            验证并阅读
          </Button>
        </div>
      </div>
    )
  }

  if (shareCode && publicError) {
    return (
      <div className="min-h-dvh paper-texture flex items-center justify-center px-4">
        <div className="text-center space-y-3">
          <p className="text-sm text-muted-foreground">{publicError}</p>
          <Button variant="outline" size="sm" onClick={onBack}>返回首页</Button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-dvh paper-texture flex flex-col">
      <a className="skip-link" href="#reader-main">跳至阅读预览</a>

      {currentAudioUrl && (
        <audio
          ref={audioRef}
          src={currentAudioUrl}
          onTimeUpdate={(e) => setElapsed(e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => setRealDuration(e.currentTarget.duration || 0)}
          onEnded={() => setPlaying(false)}
        />
      )}

      <header className="border-b bg-card shrink-0">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <button
            onClick={onBack}
            className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors min-h-[36px] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{shareCode ? '进入苏报墨宝工作台' : '返回工作台'}</span>
          </button>
          <span className="text-xs text-muted-foreground tracking-wider">
            {shareCode ? `H5 数字阅读 · 分享码 ${shareCode}` : 'H5 阅读端预览 · 受控分享'}
          </span>
        </div>
      </header>

      <main id="reader-main" className="flex-1 flex items-center justify-center px-4 py-8 gap-12">
        <div className="m-enter w-[386px] max-w-[calc(100vw-32px)] rounded-[2.6rem] border-[10px] border-[#26211b] bg-[#26211b] shadow-[0_24px_60px_-20px_rgba(38,33,27,0.35)]">
          <div className="rounded-[1.95rem] overflow-hidden bg-[#f8f4ec] h-[730px] max-h-[calc(100dvh-132px)] flex flex-col relative">
            <div className="h-7 flex items-center justify-center shrink-0">
              <div className="w-24 h-4 bg-[#26211b] rounded-b-xl" />
            </div>

            {view === 'cover' && (
              <div className="flex-1 flex flex-col items-center justify-center px-8 text-center relative overflow-hidden">
                <img src={effectiveCover} alt={`《${effectiveTitle}》封面`} className="absolute inset-0 w-full h-full object-cover" />
                <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-black/30 to-black/65" />
                <div className="relative text-[#ede3d2]/85 text-xs tracking-[0.42em] mb-6">苏报墨宝 · 数字作品</div>
                <h1
                  className={cn(
                    'relative font-serif-cn font-bold text-white leading-snug mb-4 drop-shadow-[0_2px_8px_rgba(0,0,0,0.45)]',
                    effectiveTitle.length > 12 ? 'text-2xl' : 'text-[34px]'
                  )}
                >
                  {effectiveTitle}
                </h1>
                <div className="relative w-10 h-px bg-[#ede3d2]/60 my-4" />
                <div className="relative text-[#f3eadb] font-serif-cn text-lg mb-1">{effectiveAuthor} 著</div>
                <div className="relative text-[#ede3d2]/75 text-xs mb-9">{effectiveRole}</div>
                <p className="relative text-white/88 text-sm leading-7 mb-10">{effectiveTheme}</p>
                <button
                  onClick={() => setScreen('toc')}
                  className="relative px-8 py-3 rounded-full bg-[#f5efe4] text-[#842e1f] font-medium text-sm hover:bg-white transition-colors cursor-pointer"
                >
                  开始阅读
                </button>
                <div className="absolute bottom-5 text-[#ede3d2]/65 text-xs tabular-nums">
                  图文 · 有声 · {wordsLabel}
                </div>
              </div>
            )}

            {view === 'toc' && (
              <div className="flex-1 flex flex-col overflow-hidden">
                <div className="px-5 pt-3 pb-3 flex items-center gap-2 border-b border-[#e5ddcb] shrink-0">
                  <button
                    onClick={() => setScreen('cover')}
                    className="text-xs text-[#7c715e] hover:text-[#9e3826] inline-flex items-center gap-0.5 mr-1 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />封面
                  </button>
                  <ListOrdered className="w-4 h-4 text-[#9e3826]" />
                  <span className="font-serif-cn font-bold text-sm">目录</span>
                  <span className="text-xs text-[#7c715e] ml-auto tabular-nums">
                    {wordsLabel} · {effectiveChapters.length} 章
                  </span>
                </div>
                <div className="flex-1 overflow-y-auto scrollbar-thin px-5 py-2">
                  {effectiveChapters.map((ch) => {
                    const hasAudio = shareCode
                      ? ch.audio?.status === 'ready'
                      : audioState[ch.id] === 'ready' || ch.audio?.status === 'ready'
                    return (
                      <button
                        key={ch.id}
                        onClick={() => goChapter(ch.id)}
                        className="w-full flex items-center gap-3 py-3.5 border-b border-[#ece5d5] text-left group cursor-pointer"
                      >
                        <div className="w-12 h-12 rounded-md overflow-hidden shrink-0 border border-[#e5ddcb]">
                          <img
                            src={ch.illustrationImg || assetUrl('images/ill-canal.jpg')}
                            alt={ch.illustration || ch.title}
                            className="m-zoom-img w-full h-full object-cover"
                          />
                        </div>
                        <span className="min-w-0 flex-1">
                          <span className="block font-serif-cn font-bold text-[15px] text-[#26211b] group-hover:text-[#9e3826] transition-colors">
                            {ch.no} · {ch.title}
                          </span>
                          <span className="block text-xs text-[#7c715e] truncate mt-0.5">{ch.intro}</span>
                        </span>
                        <span className="ml-auto flex items-center gap-1.5 shrink-0">
                          {hasAudio && (
                            <Headphones className="w-3.5 h-3.5 text-[#9e3826]" />
                          )}
                          <ChevronRight className="w-4 h-4 text-[#7c715e] group-hover:text-[#9e3826] transition-colors" />
                        </span>
                      </button>
                    )
                  })}
                </div>
                {effectiveChapters[0] && (
                  <div className="px-5 py-4 border-t border-[#e5ddcb] shrink-0">
                    <button
                      onClick={() => goChapter(effectiveChapters[0].id)}
                      className="w-full py-3 rounded-full bg-[#9e3826] text-[#faf6ee] text-sm font-medium hover:bg-[#842e1f] transition-colors flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <BookOpen className="w-4 h-4" />
                      <span>从第一章开始</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {view === 'read' && chapterData && active && (
              <div className="flex-1 flex flex-col overflow-hidden">
                <div className="px-4 pt-2.5 pb-2 flex items-center gap-2 border-b border-[#e5ddcb] shrink-0">
                  <button
                    onClick={() => {
                      audioRef.current?.pause()
                      setPlaying(false)
                      setScreen('toc')
                      onSelectChapter(undefined)
                    }}
                    className="text-xs text-[#7c715e] hover:text-[#9e3826] flex items-center gap-0.5 shrink-0 min-h-[28px] cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />目录
                  </button>
                  <span className="text-xs text-[#5d5446] font-medium mx-auto truncate">
                    {chapterData.no} · {chapterData.title}
                  </span>
                  <button
                    onClick={() => setFontIdx((i) => (i + 1) % fontSizes.length)}
                    className="inline-flex items-center gap-1 text-xs text-[#7c715e] hover:text-[#26211b] px-1.5 py-0.5 rounded border border-[#e5ddcb] shrink-0 cursor-pointer"
                    title="切换正文字号"
                    aria-label={`当前字号：${fontSizes[fontIdx].label}，点击切换`}
                  >
                    <Type className="w-3 h-3" />
                    <span>{fontSizes[fontIdx].label}</span>
                  </button>
                  <span className="text-xs text-[#7c715e] tabular-nums shrink-0">
                    {activeIdx + 1}/{arts.length}
                  </span>
                </div>

                {arts.length > 1 && (
                  <div className="flex gap-1.5 px-4 py-2 overflow-x-auto scrollbar-thin border-b border-[#ece5d5] shrink-0">
                    {arts.map((a, i) => (
                      <button
                        key={a.id}
                        onClick={() => setArticleId(a.id)}
                        className={cn(
                          'shrink-0 px-2.5 py-1 rounded-full text-xs border transition-colors cursor-pointer',
                          i === activeIdx
                            ? 'bg-[#9e3826] text-[#faf6ee] border-[#9e3826]'
                            : 'text-[#6e6454] border-[#e5ddcb] hover:bg-[#efe8da]'
                        )}
                      >
                        {i + 1}. {a.title.split('：')[0]}
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex-1 overflow-y-auto scrollbar-thin px-6 py-5">
                  <h2 className="font-serif-cn text-[21px] font-bold text-[#26211b] leading-snug mb-1.5">
                    {active.title}
                  </h2>
                  <div className="text-xs text-[#7c715e] mb-5">{active.date} · {active.source}</div>
                  {chapterData.illustrationImg && (
                    <div className="rounded-lg overflow-hidden mb-5 border border-[#e5ddcb]">
                      <img
                        src={chapterData.illustrationImg}
                        alt={chapterData.illustration || chapterData.title}
                        className="w-full h-44 object-cover block"
                      />
                    </div>
                  )}
                  {active.paras.map((p, i) => (
                    <p
                      key={i}
                      className={cn('text-[#322b23] mb-4 text-justify font-serif-cn font-normal', fontSizes[fontIdx].cls)}
                    >
                      {p}
                    </p>
                  ))}
                  <div className="text-center text-[#7c715e] text-xs py-5 border-t border-dashed border-[#e0d7c4] mt-6">
                    {nextArticle ? (
                      <button
                        onClick={() => setArticleId(nextArticle.id)}
                        className="hover:text-[#9e3826] transition-colors cursor-pointer"
                      >
                        —— 本篇完 · 下一篇《{nextArticle.title.split('：')[0]}》 ——
                      </button>
                    ) : nextChapter ? (
                      <button
                        onClick={() => goChapter(nextChapter.id)}
                        className="hover:text-[#9e3826] transition-colors cursor-pointer"
                      >
                        —— 本章完 · 下一章《{nextChapter.title}》 ——
                      </button>
                    ) : (
                      <span>—— 全书完 ——</span>
                    )}
                  </div>
                </div>

                {/* 章节音频条（优先播放真实合成 MP3） */}
                <div className="border-t border-[#e5ddcb] bg-[#f1eadc] px-4 py-3 flex items-center gap-3 shrink-0">
                  <button
                    onClick={togglePlay}
                    className="w-10 h-10 rounded-full bg-[#9e3826] text-[#faf6ee] flex items-center justify-center shrink-0 hover:bg-[#842e1f] transition-colors cursor-pointer"
                    aria-label={playing ? '暂停' : '播放本章有声'}
                  >
                    {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
                  </button>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-medium text-[#26211b] truncate">
                        本章有声 · {chapterData.title}
                      </span>
                      {playing && (
                        <span className="inline-flex items-end gap-[2px] h-3 shrink-0" aria-hidden="true">
                          <span className="eq-bar w-[2px] h-full bg-[#9e3826] rounded-full" />
                          <span className="eq-bar w-[2px] h-full bg-[#9e3826] rounded-full [animation-delay:0.2s]" />
                          <span className="eq-bar w-[2px] h-full bg-[#9e3826] rounded-full [animation-delay:0.4s]" />
                        </span>
                      )}
                    </div>
                    <div className="mt-1.5 h-1.5 rounded-full bg-[#dcd2bc] overflow-hidden">
                      <div
                        className="h-full bg-[#9e3826] rounded-full transition-all duration-300"
                        style={{ width: `${Math.max(4, pct)}%` }}
                      />
                    </div>
                  </div>
                  <span className="text-xs text-[#6e6454] tabular-nums shrink-0">
                    {fmtSeconds(elapsed)} / {realDuration ? fmtSeconds(realDuration) : currentAudioDuration}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        <aside className="hidden xl:block w-64 space-y-5">
          <div className="text-xs font-medium text-primary">阅读端说明</div>
          <div className="divide-y border-y">
            {[
              ['封面', '与工作台选定封面实时同步，竖排衬线题签'],
              ['目录', '章节导读、有声状态与插画一体呈现'],
              ['阅读', '支持三档字号切换与真实合成章节语音伴读'],
              ['分享', '支持独立受控分享链接与访问密码保护'],
            ].map(([t, d]) => (
              <div key={t} className="py-3.5">
                <div className="font-serif-cn font-bold text-sm text-foreground mb-1">{t}</div>
                <p className="text-xs text-muted-foreground leading-relaxed">{d}</p>
              </div>
            ))}
          </div>
        </aside>
      </main>
    </div>
  )
}
