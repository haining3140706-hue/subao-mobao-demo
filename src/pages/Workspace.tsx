import { useEffect, useState } from 'react'
import { ArrowLeft, Smartphone, AlertTriangle, ArrowRight } from 'lucide-react'
import Seal from '@/components/Seal'
import Modal from '@/components/Modal'
import { StepSidebar, StepStrip } from '@/components/StepNav'
import StepActionBar from '@/components/StepActionBar'
import { work } from '@/data/mock'
import { STEP_ORDER, stepName, stepsMissing } from '@/data/steps'
import type { StepId } from '@/types'
import { countWords, useDemo } from '@/store/demo'
import { buildManifest, downloadText, makeCtx } from '@/lib/deliverables'
import Materials from '@/sections/Materials'
import Outline from '@/sections/Outline'
import Compose from '@/sections/Compose'
import Proofread from '@/sections/Proofread'
import Produce from '@/sections/Produce'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'

interface Props {
  step: StepId
  chapter?: string
  onNavigate: (step: StepId, chapter?: string) => void
  onHome: () => void
  onOpenReader: () => void
}

export default function Workspace({ step, chapter, onNavigate, onHome, onOpenReader }: Props) {
  const {
    backendConnected, workTitle, workAuthor, workTemplate, draft,
    completion, showToast, chaptersList,
    chapterModes, setChapterMode,
    composeChapter, setComposeChapter,
    outlineStep, setOutlineStep,
    outlineConfirmed, confirmOutline,
    uploads, content, errata, pdfConfirmedAt, audioState, audioDurations,
    materialPool, recycled, bundleDownloadUrl,
  } = useDemo()

  const [pending, setPending] = useState<StepId | null>(null)
  const missing = pending ? stepsMissing(pending, completion) : []

  useEffect(() => {
    if (chapter) setComposeChapter(chapter)
  }, [chapter, setComposeChapter])

  const effectiveChapter =
    chaptersList.some((c) => c.id === (chapter ?? composeChapter))
      ? (chapter ?? composeChapter)
      : (chaptersList[0]?.id ?? 'c1')

  const requestStep = (target: StepId) => {
    if (target === step) return
    if (stepsMissing(target, completion).length) {
      setPending(target)
      return
    }
    onNavigate(target, target === 'compose' ? effectiveChapter : undefined)
  }

  const goNext = () => {
    const next = STEP_ORDER[STEP_ORDER.indexOf(step) + 1]
    if (next) onNavigate(next)
  }

  const packAll = () => {
    if (bundleDownloadUrl) {
      const a = document.createElement('a')
      a.href = bundleDownloadUrl
      a.download = `《${workTitle}》成果交付包.zip`
      a.click()
      showToast(`正在打包下载《${workTitle}》完整成果包（ZIP）`)
      return
    }
    downloadText(
      `《${workTitle}》成果交付清单.txt`,
      buildManifest(
        makeCtx({
          title: workTitle,
          draft,
          articles: draft ? uploads.filter((u) => u.status === 'done').length : work.stats.articles,
          errata,
          pdfConfirmedAt,
          audioState,
          chaptersList,
          audioDurations,
        })
      )
    )
    showToast(`《${workTitle}》成果交付清单已导出`)
  }

  const goCompose = (chapterId?: string) => {
    const target = chapterId ?? effectiveChapter
    setComposeChapter(target)
    onNavigate('compose', target)
  }

  const doneCount = STEP_ORDER.filter((s) => completion[s]).length
  const liveArticleCount =
    materialPool.filter((m) => !recycled.includes(m.id)).length + uploads.length
  const liveWords = chaptersList.reduce((sum, c) => sum + countWords(content[c.id] ?? ''), 0)

  return (
    <div className="h-dvh flex flex-col paper-texture overflow-hidden">
      <a className="skip-link" href="#main-content">跳至主内容</a>

      <header className="border-b bg-card sticky top-0 z-20 shrink-0">
        <div className="px-4 sm:px-5 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              onClick={onHome}
              className="w-9 h-9 rounded-md hover:bg-accent flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors shrink-0"
              aria-label="返回作品列表"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <Seal size={28} />
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-serif-cn font-bold text-base truncate">《{workTitle}》</span>
              <Badge variant="secondary" className="font-normal text-xs shrink-0 hidden sm:inline-flex">
                {workTemplate}
              </Badge>
              {draft && (
                <Badge variant="outline" className="text-xs text-amber-800 border-amber-300 bg-amber-50/70 shrink-0">
                  草稿
                </Badge>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <span className="text-xs text-muted-foreground tabular-nums hidden xl:inline">
              已完成 {doneCount}/{STEP_ORDER.length}
            </span>
            <span className="hidden md:inline-block w-px h-4 bg-border" />
            <span className="text-xs text-muted-foreground hidden md:inline">作者：{workAuthor}</span>
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={onOpenReader}
              aria-label="H5 阅读端预览"
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">H5 阅读端预览</span>
            </Button>
          </div>
        </div>
      </header>

      <StepStrip step={step} completion={completion} onSelect={requestStep} />

      <div className="flex flex-1 min-h-0">
        <aside className="w-64 shrink-0 border-r bg-sidebar-background hidden lg:flex flex-col">
          <div className="flex-1 min-h-0 overflow-y-auto scrollbar-thin p-4">
            <div className="text-xs font-medium text-muted-foreground px-3 mb-2.5">作品形成流程</div>
            <StepSidebar step={step} completion={completion} onSelect={requestStep} />
          </div>

          <div className="p-4 border-t shrink-0">
            <div className="rounded-lg border bg-card p-3.5">
              <div className="text-xs text-muted-foreground mb-2.5 flex items-center justify-between">
                <span className="font-medium text-foreground/80">作品概况</span>
                <span className="tabular-nums font-medium text-primary">{doneCount}/{STEP_ORDER.length} 步</span>
              </div>
              <dl className="space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">收录稿件</dt>
                  <dd className="tabular-nums font-medium">{liveArticleCount} 篇</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">书稿规模</dt>
                  <dd className="tabular-nums font-medium">
                    {backendConnected || draft ? (liveWords > 0 ? `${liveWords} 字` : '待编纂') : work.stats.words}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">章节结构</dt>
                  <dd className="tabular-nums font-medium">{chaptersList.length} 章</dd>
                </div>
              </dl>
              <div className="mt-3 h-1.5 rounded-full bg-secondary overflow-hidden">
                <div
                  className="h-full bg-primary rounded-full transition-all duration-300"
                  style={{ width: `${(doneCount / STEP_ORDER.length) * 100}%` }}
                />
              </div>
            </div>
          </div>
        </aside>

        <main id="main-content" className="flex-1 min-w-0 overflow-y-auto scrollbar-thin px-4 sm:px-6 pt-6 flex flex-col">
          <div className="max-w-5xl mx-auto w-full flex-1">
            {step === 'materials' && <Materials />}
            {step === 'outline' && (
              <Outline
                chapterModes={chapterModes}
                onModeChange={setChapterMode}
                onEnterCompose={goCompose}
                wizardStep={outlineStep}
                onWizardStepChange={setOutlineStep}
                confirmed={outlineConfirmed}
                onConfirm={() => {
                  confirmOutline()
                  goCompose()
                }}
              />
            )}
            {step === 'compose' && (
              <Compose
                chapterId={effectiveChapter}
                onChapterChange={(id) => {
                  setComposeChapter(id)
                  onNavigate('compose', id)
                }}
                mode={chapterModes[effectiveChapter] ?? 'assist'}
                onBackToOutline={() => onNavigate('outline')}
              />
            )}
            {step === 'proofread' && <Proofread />}
            {step === 'produce' && <Produce onOpenReader={onOpenReader} />}
          </div>

          <StepActionBar
            step={step}
            completion={completion}
            blockedBy={stepsMissing(step, completion)}
            onPrimary={step === 'produce' ? packAll : goNext}
          />
        </main>
      </div>

      <Modal
        open={!!pending}
        onClose={() => setPending(null)}
        title="这一步的前置还没完成"
        width={460}
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setPending(null)}>留在本步</Button>
            <Button
              size="sm"
              className="gap-1.5"
              onClick={() => {
                const t = pending
                setPending(null)
                if (t) onNavigate(t, t === 'compose' ? effectiveChapter : undefined)
              }}
            >
              <span>仍要前往</span>
              <ArrowRight className="w-3.5 h-3.5 m-arrow" />
            </Button>
          </>
        }
      >
        <div className="px-6 py-5">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <p className="text-sm leading-relaxed text-foreground/85">
              要进入「<span className="font-medium text-foreground">{pending ? stepName(pending) : ''}</span>」，建议先完成
              <span className="font-medium text-foreground"> {missing.map((m) => stepName(m)).join('、')} </span>
              。直接前往不会丢失数据，但该步骤将基于当前不完整的进度展开处理。
            </p>
          </div>
          <div className="mt-4 rounded-lg bg-secondary/70 px-3.5 py-2.5 text-xs text-muted-foreground leading-relaxed">
            提示：跳步仅作提醒不做强拦，随时可返回前一步补齐。
          </div>
        </div>
      </Modal>
    </div>
  )
}
