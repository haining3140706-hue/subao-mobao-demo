import { useState } from 'react'
import { SpellCheck, Loader2, FileDown, CheckCircle2, Send, RefreshCw, Eye, AlertTriangle } from 'lucide-react'
import { countWords, useDemo } from '@/store/demo'
import { buildAnnotatedManuscript } from '@/lib/annotatedDoc'
import { downloadText } from '@/lib/deliverables'
import type { ErrataItem } from '@/types'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const TYPES: ErrataItem['type'][] = ['字词标点', '事实疑点', '体例格式', '表述一致性', '导向风险']

export default function Proofread() {
  const {
    workTitle,
    workAuthor,
    workAuthorRole,
    chaptersList,
    content,
    errata,
    proofPhase: phase,
    proofProgress: progress,
    proofCurrentChapter,
    startProofread,
    annotatedHtmlDownloadUrl,
    showToast,
  } = useDemo()

  const [selectedType, setSelectedType] = useState<ErrataItem['type'] | '全部' | null>(null)

  const download = () => {
    if (annotatedHtmlDownloadUrl) {
      const a = document.createElement('a')
      a.href = annotatedHtmlDownloadUrl
      a.download = `《${workTitle}》审校批注稿.html`
      a.click()
      showToast(`《${workTitle}》审校批注稿已下载，浏览器打开可另存 PDF`)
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
    showToast(`《${workTitle}》审校批注稿已下载，浏览器打开可另存 PDF`)
  }

  const totalWords = chaptersList.reduce((sum, c) => sum + countWords(content[c.id] ?? ''), 0)
  const canSubmitProofread = totalWords >= 20
  const scannedChapters = Math.round((progress / 100) * chaptersList.length)
  const previewList =
    selectedType === null
      ? []
      : selectedType === '全部'
        ? errata
        : errata.filter((e) => e.type === selectedType)

  return (
    <div className="m-enter">
      <div className="mb-5">
        <h2 className="font-serif-cn text-2xl font-bold tracking-tight">智能审校</h2>
        <p className="text-sm text-muted-foreground mt-1">
          覆盖字词标点、体例格式、表述一致性、事实疑点与导向风险，完成后一键下载可打印修订的批注稿
        </p>
      </div>

      <div className="bg-card border rounded-xl px-6 py-6">
        <div className="flex flex-col sm:flex-row sm:items-start gap-4">
          <div
            className={cn(
              'w-12 h-12 rounded-xl flex items-center justify-center shrink-0 border',
              phase === 'done'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                : 'bg-primary/[0.06] border-primary/15 text-primary'
            )}
          >
            {phase === 'running' ? (
              <Loader2 className="w-6 h-6 animate-spin" />
            ) : phase === 'done' ? (
              <CheckCircle2 className="w-6 h-6" />
            ) : (
              <SpellCheck className="w-6 h-6" />
            )}
          </div>

          <div className="min-w-0 flex-1">
            {phase === 'idle' && (
              <>
                <h3 className="font-serif-cn text-lg font-bold mb-1">当前书稿尚未提交审校</h3>
                <p className="text-sm text-muted-foreground leading-relaxed max-w-2xl">
                  提交后将对《{workTitle}》全书 {chaptersList.length} 章进行智能扫描，审校完成后直接下载正文高亮的批注稿，无需逐条勾选处置。
                </p>
                {!canSubmitProofread && (
                  <p className="mt-2.5 text-xs text-amber-800 inline-flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>当前全书正文内容为空（{totalWords} 字），请先在「章节编纂」撰写或生成正文后再提交审校。</span>
                  </p>
                )}
              </>
            )}

            {phase === 'running' && (
              <>
                <h3 className="font-serif-cn text-lg font-bold mb-1">正在审校中…</h3>
                <p className="text-sm text-muted-foreground mb-3.5">
                  {proofCurrentChapter
                    ? `正在核验：${proofCurrentChapter}`
                    : '正在逐章核验字词、体例、事实与导向表达，请稍候'}
                </p>
                <div className="max-w-md h-2 rounded-full bg-secondary overflow-hidden mb-2">
                  <div
                    className="h-full bg-primary rounded-full transition-all duration-150"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {progress}% · 已完成 {scannedChapters} / {chaptersList.length} 章
                  </span>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  {chaptersList.map((ch, idx) => {
                    const done = idx < scannedChapters
                    const active = idx === scannedChapters && progress < 100
                    return (
                      <span
                        key={ch.id}
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs transition-colors',
                          done
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : active
                              ? 'bg-primary/[0.06] border-primary/30 text-primary font-medium'
                              : 'bg-background border-border text-muted-foreground'
                        )}
                      >
                        {done ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : active ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : null}
                        <span>{ch.no}</span>
                      </span>
                    )
                  })}
                </div>
              </>
            )}

            {phase === 'done' && (
              <>
                <div className="flex items-center gap-2.5 flex-wrap mb-1">
                  <h3 className="font-serif-cn text-lg font-bold text-emerald-800">审校完成</h3>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    全书 {chaptersList.length} 章 · 共定位 {errata.length} 处批注
                  </span>
                </div>
                <p className="text-sm text-muted-foreground leading-relaxed max-w-2xl">
                  批注稿已按章节挂接于正文之后，可定位的原句已在文中高亮并标注序号，下载后可直接打印或另存 PDF 供作者与编辑修订。
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-2.5">
                  <Button size="sm" className="gap-1.5" onClick={download}>
                    <FileDown className="w-3.5 h-3.5" />
                    <span>下载批注稿</span>
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="gap-1.5"
                    onClick={() => {
                      setSelectedType(null)
                      startProofread()
                    }}
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>重新提交审校</span>
                  </Button>
                  <span className="text-xs text-muted-foreground">重新提交将开启新一轮，上一轮批注稿留档</span>
                </div>
              </>
            )}
          </div>

          {phase === 'idle' && (
            <Button
              size="lg"
              className="gap-2 shrink-0 self-start"
              disabled={!canSubmitProofread}
              onClick={startProofread}
            >
              <Send className="w-4 h-4" />
              <span>提交审校</span>
            </Button>
          )}
        </div>

        {phase === 'done' && (
          <div className="mt-5 pt-4 border-t flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground mr-1">批注分布</span>
            {TYPES.map((t) => {
              const n = errata.filter((e) => e.type === t).length
              if (!n) return null
              const active = selectedType === t
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => setSelectedType(active ? null : t)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs transition-colors cursor-pointer',
                    active
                      ? 'bg-primary text-primary-foreground border-primary font-medium'
                      : 'bg-background hover:bg-accent text-foreground border-border'
                  )}
                >
                  <span>{t}</span>
                  <span className={cn('tabular-nums font-medium', active ? 'text-primary-foreground' : 'text-primary')}>
                    {n}
                  </span>
                </button>
              )
            })}
            <button
              type="button"
              onClick={() => setSelectedType(selectedType === '全部' ? null : '全部')}
              className="ml-auto inline-flex items-center gap-1 text-xs text-primary hover:underline cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>{selectedType ? '收起摘要预览' : '在线预览批注摘要'}</span>
            </button>
          </div>
        )}
      </div>

      {phase === 'done' && selectedType && (
        <div className="mt-4 bg-card border rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b bg-secondary/40 flex items-center justify-between text-xs text-muted-foreground">
            <span>
              批注摘要预览 · {selectedType === '全部' ? `全部 ${previewList.length} 处` : `${selectedType}（${previewList.length} 处）`}
            </span>
            <span>仅作速览，完整正文高亮版请下载批注稿</span>
          </div>
          <div className="divide-y">
            {previewList.map((item, idx) => (
              <div key={item.id} className="px-5 py-3.5 text-sm">
                <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1.5 flex-wrap">
                  <span className="w-5 h-5 rounded-full bg-primary/10 text-primary font-medium inline-flex items-center justify-center tabular-nums">
                    {idx + 1}
                  </span>
                  <span className="font-medium text-foreground/85">{item.chapter}</span>
                  <span>·</span>
                  <span>{item.location}</span>
                  <span className="px-1.5 py-0.5 rounded bg-secondary text-secondary-foreground">{item.type}</span>
                </div>
                <div className="pl-7 space-y-1">
                  <p className="text-xs text-muted-foreground font-serif-cn font-normal">
                    原文：<span className="bg-amber-100/90 text-foreground px-1 rounded">{item.quote}</span>
                  </p>
                  <p className="text-sm text-foreground/90 leading-relaxed">{item.suggestion}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
