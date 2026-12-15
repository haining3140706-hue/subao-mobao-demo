import { ArrowRight, CheckCircle2, CircleDashed, Download } from 'lucide-react'
import { STEP_META, stepIndex, stepMetaOf } from '@/data/steps'
import type { StepId } from '@/types'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/* ────────────────────────────────────────────────────────────
   底部主操作条：固定高度、不透明底色 + 1px 细线，每步主 CTA 唯一落点。
   ──────────────────────────────────────────────────────────── */

interface Props {
  step: StepId
  completion: Record<StepId, boolean>
  onPrimary: () => void
  busy?: boolean
  blockedBy?: StepId[]
}

export default function StepActionBar({ step, completion, onPrimary, busy, blockedBy = [] }: Props) {
  const meta = stepMetaOf(step)
  const done = completion[step]
  const last = stepIndex(step) === STEP_META.length - 1
  const nextMeta = last ? null : STEP_META[stepIndex(step) + 1]
  const hint = done
    ? '本步已完成'
    : blockedBy.length
      ? `请先完成「${blockedBy.map((s) => stepMetaOf(s).name).join('、')}」`
      : meta.todoHint

  return (
    <div className="sticky bottom-0 z-10 -mx-4 sm:-mx-6 mt-10 border-t bg-card px-4 sm:px-6 py-3">
      <div className="max-w-5xl mx-auto flex items-center gap-3">
        <span className="text-xs text-muted-foreground tabular-nums shrink-0 hidden sm:inline">
          第 {stepIndex(step) + 1} / {STEP_META.length} 步
        </span>
        <span className="hidden sm:block w-px h-4 bg-border shrink-0" />
        <span className="text-sm font-medium shrink-0">{meta.name}</span>
        <span
          className={cn(
            'flex items-center gap-1.5 text-xs min-w-0 truncate',
            done ? 'text-emerald-700' : 'text-amber-800'
          )}
        >
          {done ? (
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <CircleDashed className="w-3.5 h-3.5 shrink-0" />
          )}
          <span className="truncate">{hint}</span>
        </span>
        <div className="ml-auto flex items-center gap-3 shrink-0">
          {nextMeta && done && (
            <span className="text-xs text-muted-foreground hidden md:inline">下一步：{nextMeta.name}</span>
          )}
          <Button className="gap-1.5" disabled={!done || busy} onClick={onPrimary}>
            {last ? <Download className="w-4 h-4" /> : null}
            <span>{meta.cta}</span>
            {last ? null : <ArrowRight className="w-4 h-4 m-arrow" />}
          </Button>
        </div>
      </div>
    </div>
  )
}
