import { useEffect, useState } from 'react'
import {
  ArrowLeft, Play, Pause, ChevronRight, Headphones,
  ListOrdered, BookOpen, ChevronLeft, Type,
} from 'lucide-react'
import { chapters, coverCandidates, work } from '@/data/mock'
import { assetUrl } from '@/lib/asset'
import { articlesOfChapter } from '@/data/readerContent'
import { useDemo } from '@/store/demo'
import { cn } from '@/lib/utils'

interface Props {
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
  const [m, s] = (mmss ?? '06:00').split(':').map(Number)
  return (m || 0) * 60 + (s || 0)
}

const fmtSeconds = (sec: number) => {
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export default function Reader({ chapter, onSelectChapter, onBack }: Props) {
  const { workTitle, cover, audioState } = useDemo()
  const [screen, setScreen] = useState<'cover' | 'toc'>('cover')
  const [articleId, setArticleId] = useState<string | null>(null)
  const [playing, setPlaying] = useState(false)
  const [elapsed, setElapsed] = useState(38)
  const [fontIdx, setFontIdx] = useState(1)

  const coverImg = coverCandidates.find((c) => c.id === cover)?.img ?? assetUrl('images/cover-red.jpg')
  const view = chapter ? 'read' : screen
  const chapterData = chapters.find((c) => c.id === chapter)
  const arts = chapter ? articlesOfChapter(chapter) : []
  const activeIdx = Math.max(0, arts.findIndex((a) => a.id === articleId))
  const active = arts[activeIdx]
  const nextArticle = arts[activeIdx + 1]
  const nextChapter = chapterData
    ? chapters[chapters.findIndex((c) => c.id === chapterData.id) + 1]
    : undefined

  const totalSec = parseSeconds(chapterData?.audio?.duration)
  const pct = totalSec > 0 ? Math.min(100, Math.round((elapsed / totalSec) * 100)) : 6

  useEffect(() => {
    if (!playing) return
    const timer = setInterval(() => {
      setElapsed((s) => (s + 1 >= totalSec ? 0 : s + 1))
    }, 1000)
    return () => clearInterval(timer)
  }, [playing, totalSec])

  const goChapter = (id: string) => {
    setArticleId(null)
    setPlaying(false)
    setElapsed(0)
    onSelectChapter(id)
  }

  return (
    <div className="min-h-dvh paper-texture flex flex-col">
      <a className="skip-link" href="#reader-main">跳至阅读预览</a>

      <header className="border-b bg-card shrink-0">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <button
            onClick={onBack}
            className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors min-h-[36px]"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>返回工作台</span>
          </button>
          <span className="text-xs text-muted-foreground tracking-wider">H5 阅读端预览 · 受控分享</span>
        </div>
      </header>

      <main id="reader-main" className="flex-1 flex items-center justify-center px-4 py-8 gap-12">
        {/* 手机阅读框架 */}
        <div className="m-enter w-[386px] max-w-[calc(100vw-32px)] rounded-[2.6rem] border-[10px] border-[#26211b] bg-[#26211b] shadow-[0_24px_60px_-20px_rgba(38,33,27,0.35)]">
          <div className="rounded-[1.95rem] overflow-hidden bg-[#f8f4ec] h-[730px] max-h-[calc(100dvh-132px)] flex flex-col relative">
            {/* 顶部听筒槽 */}
            <div className="h-7 flex items-center justify-center shrink-0">
              <div className="w-24 h-4 bg-[#26211b] rounded-b-xl" />
            </div>

            {view === 'cover' && (
              <div className="flex-1 flex flex-col items-center justify-center px-8 text-center relative overflow-hidden">
                <img src={coverImg} alt={`《${workTitle}》封面`} className="absolute inset-0 w-full h-full object-cover" />
                <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-black/30 to-black/65" />
                <div className="relative text-[#ede3d2]/85 text-xs tracking-[0.42em] mb-6">苏报墨宝 · 数字作品</div>
                <h1 className="relative font-serif-cn text-[34px] font-bold text-white leading-snug mb-4 drop-shadow-[0_2px_8px_rgba(0,0,0,0.45)]">
                  {workTitle}
                </h1>
                <div className="relative w-10 h-px bg-[#ede3d2]/60 my-4" />
                <div className="relative text-[#f3eadb] font-serif-cn text-lg mb-1">{work.author} 著</div>
                <div className="relative text-[#ede3d2]/75 text-xs mb-9">{work.authorRole}</div>
                <p className="relative text-white/88 text-sm leading-7 mb-10">{work.theme}</p>
                <button
                  onClick={() => setScreen('toc')}
                  className="relative px-8 py-3 rounded-full bg-[#f5efe4] text-[#842e1f] font-medium text-sm hover:bg-white transition-colors cursor-pointer"
                >
                  开始阅读
                </button>
                <div className="absolute bottom-5 text-[#ede3d2]/65 text-xs tabular-nums">
                  图文 · 有声 · {work.stats.words}
                </div>
              </div>
            )}

            {view === 'toc' && (
              <div className="flex-1 flex flex-col overflow-hidden">
                <div className="px-5 pt-3 pb-3 flex items-center gap-2 border-b border-[#e5ddcb] shrink-0">
                  <button
                    onClick={() => setScreen('cover')}
                    className="text-xs text-[#7c715e] hover:text-[#9e3826] inline-flex items-center gap-0.5 mr-1"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />封面
                  </button>
                  <ListOrdered className="w-4 h-4 text-[#9e3826]" />
                  <span className="font-serif-cn font-bold text-sm">目录</span>
                  <span className="text-xs text-[#7c715e] ml-auto tabular-nums">
                    {work.stats.words} · {chapters.length} 章
                  </span>
                </div>
                <div className="flex-1 overflow-y-auto scrollbar-thin px-5 py-2">
                  {chapters.map((ch) => {
                    const hasAudio = audioState[ch.id] === 'ready' || ch.audio?.status === 'ready'
                    return (
                      <button
                        key={ch.id}
                        onClick={() => goChapter(ch.id)}
                        className="w-full flex items-center gap-3 py-3.5 border-b border-[#ece5d5] text-left group cursor-pointer"
                      >
                        <div className="w-12 h-12 rounded-md overflow-hidden shrink-0 border border-[#e5ddcb]">
                          <img
                            src={ch.illustrationImg}
                            alt={ch.illustration}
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
                            <Headphones
                              className={cn(
                                'w-3.5 h-3.5',
                                audioState[ch.id] === 'ready' ? 'text-[#9e3826]' : 'text-[#9e3826]/45'
                              )}
                            />
                          )}
                          <ChevronRight className="w-4 h-4 text-[#7c715e] group-hover:text-[#9e3826] transition-colors" />
                        </span>
                      </button>
                    )
                  })}
                </div>
                <div className="px-5 py-4 border-t border-[#e5ddcb] shrink-0">
                  <button
                    onClick={() => goChapter(chapters[0].id)}
                    className="w-full py-3 rounded-full bg-[#9e3826] text-[#faf6ee] text-sm font-medium hover:bg-[#842e1f] transition-colors flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <BookOpen className="w-4 h-4" />
                    <span>从第一章开始</span>
                  </button>
                </div>
              </div>
            )}

            {view === 'read' && chapterData && active && (
              <div className="flex-1 flex flex-col overflow-hidden">
                <div className="px-4 pt-2.5 pb-2 flex items-center gap-2 border-b border-[#e5ddcb] shrink-0">
                  <button
                    onClick={() => {
                      setScreen('toc')
                      onSelectChapter(undefined)
                    }}
                    className="text-xs text-[#7c715e] hover:text-[#9e3826] flex items-center gap-0.5 shrink-0 min-h-[28px]"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />目录
                  </button>
                  <span className="text-xs text-[#5d5446] font-medium mx-auto truncate">
                    {chapterData.no} · {chapterData.title}
                  </span>
                  <button
                    onClick={() => setFontIdx((i) => (i + 1) % fontSizes.length)}
                    className="inline-flex items-center gap-1 text-xs text-[#7c715e] hover:text-[#26211b] px-1.5 py-0.5 rounded border border-[#e5ddcb] shrink-0"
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

                {/* 本章篇目切换 */}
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

                {/* 正文阅读区 */}
                <div className="flex-1 overflow-y-auto scrollbar-thin px-6 py-5">
                  <h2 className="font-serif-cn text-[21px] font-bold text-[#26211b] leading-snug mb-1.5">
                    {active.title}
                  </h2>
                  <div className="text-xs text-[#7c715e] mb-5">{active.date} · {active.source}</div>
                  <div className="rounded-lg overflow-hidden mb-5 border border-[#e5ddcb]">
                    <img
                      src={chapterData.illustrationImg}
                      alt={chapterData.illustration}
                      className="w-full h-44 object-cover block"
                    />
                  </div>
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

                {/* 章节音频条 */}
                <div className="border-t border-[#e5ddcb] bg-[#f1eadc] px-4 py-3 flex items-center gap-3 shrink-0">
                  <button
                    onClick={() => setPlaying((p) => !p)}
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
                    {fmtSeconds(elapsed)} / {chapterData.audio?.duration}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 右侧阅读端说明（静谧编辑注记） */}
        <aside className="hidden xl:block w-64 space-y-5">
          <div className="text-xs font-medium text-primary">阅读端说明</div>
          <div className="divide-y border-y">
            {[
              ['封面', '与工作台选定封面实时同步，竖排衬线题签'],
              ['目录', '章节导读、有声状态与插画一体呈现'],
              ['阅读', '支持三档字号切换与章节音频同步伴读'],
              ['分享', '打包交付后通过二维码或链接受控分发'],
            ].map(([t, d]) => (
              <div key={t} className="py-3.5">
                <div className="font-serif-cn font-bold text-sm text-foreground mb-1">{t}</div>
                <p className="text-xs text-muted-foreground leading-relaxed">{d}</p>
              </div>
            ))}
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            当前位置已同步地址栏（<code className="text-foreground/80">#/reader/{chapter ?? ''}</code>），刷新或分享均可直达该章。
          </p>
        </aside>
      </main>
    </div>
  )
}
