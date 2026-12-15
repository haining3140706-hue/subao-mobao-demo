import { Check } from 'lucide-react'
import { STEP_META, stepIndex, stepStateOf } from '@/data/steps'
import type { StepId } from '@/types'
import { cn } from '@/lib/utils'

/* ────────────────────────────────────────────────────────────
   流程导航：桌面端左侧轨线步骤栏 + 窄屏横向步骤条 + 首页只读轨迹。
   共用同一份 StepState，确保状态口径完全一致。
   ──────────────────────────────────────────────────────────── */

interface Props {
  step: StepId
  completion: Record<StepId, boolean>
  onSelect: (target: StepId) => void
}

function StepDot({ state, active, index }: { state: ReturnType<typeof stepStateOf>; active: boolean; index: number }) {
  return (
    <span
      className={cn(
        'w-6 h-6 rounded-full flex items-center justify-center text-xs font-medium tabular-nums shrink-0 border transition-colors',
        state === 'done' && 'bg-emerald-50 text-emerald-700 border-emerald-300',
        state === 'doing' && active && 'bg-primary text-primary-foreground border-primary',
        state === 'doing' && !active && 'bg-amber-50 text-amber-800 border-amber-300',
        state === 'todo' && 'bg-card text-muted-foreground border-border'
      )}
    >
      {state === 'done' ? <Check className="w-3.5 h-3.5" strokeWidth={2.4} /> : index + 1}
    </span>
  )
}

export function StepSidebar({ step, completion, onSelect }: Props) {
  return (
    <nav className="relative space-y-1" aria-label="作品形成流程">
      {STEP_META.map((s, i) => {
        const active = s.id === step
        const state = stepStateOf(s.id, step, completion)
        const isLast = i === STEP_META.length - 1
        return (
          <div key={s.id} className="relative">
            {!isLast && (
              <span
                aria-hidden="true"
                className={cn(
                  'absolute left-[23px] top-9 bottom-[-6px] w-px pointer-events-none',
                  state === 'done' ? 'bg-emerald-300' : 'bg-border'
                )}
              />
            )}
            <button
              onClick={() => onSelect(s.id)}
              aria-current={active ? 'step' : undefined}
              className={cn(
                'relative w-full flex items-start gap-3 rounded-lg px-3 py-2.5 text-left transition-colors border',
                active
                  ? 'bg-card border-foreground/15 text-foreground shadow-[0_1px_2px_rgba(38,33,27,0.04)]'
                  : 'border-transparent hover:bg-foreground/[0.04] text-foreground/85'
              )}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-2.5 bottom-2.5 w-[3px] rounded-r bg-primary"
                />
              )}
              <span className="mt-0.5 relative z-[1]">
                <StepDot state={state} active={active} index={i} />
              </span>
              <span className="min-w-0 flex-1">
                <span className={cn('block text-sm font-medium leading-snug', active && 'text-primary')}>
                  {s.name}
                </span>
                <span className="block text-xs text-muted-foreground truncate mt-0.5">
                  {state === 'done' ? '已完成' : state === 'doing' ? (active ? s.desc : '未完成') : s.desc}
                </span>
              </span>
            </button>
          </div>
        )
      })}
    </nav>
  )
}

export function StepStrip({ step, completion, onSelect }: Props) {
  return (
    <nav className="lg:hidden border-b bg-card" aria-label="作品形成流程（窄屏）">
      <div className="flex items-center gap-2 px-4 py-2 overflow-x-auto scrollbar-thin snap-x">
        {STEP_META.map((s, i) => {
          const active = s.id === step
          const state = stepStateOf(s.id, step, completion)
          return (
            <button
              key={s.id}
              onClick={() => onSelect(s.id)}
              aria-current={active ? 'step' : undefined}
              className={cn(
                'snap-start flex items-center gap-1.5 rounded-md border px-3 min-h-[38px] text-xs shrink-0 transition-colors',
                active
                  ? 'bg-primary text-primary-foreground border-primary font-medium'
                  : 'bg-background text-foreground hover:bg-accent border-border'
              )}
            >
              <StepDot state={state} active={false} index={i} />
              <span>{s.name}</span>
            </button>
          )
        })}
      </div>
    </nav>
  )
}

/** 首页进度轨迹（只读展示） */
export function StepTrail({ step, completion }: Omit<Props, 'onSelect'>) {
  return (
    <div className="flex items-center gap-2 flex-wrap">
      {STEP_META.map((s, i) => {
        const state = stepStateOf(s.id, step, completion)
        return (
          <div key={s.id} className="flex items-center gap-2">
            <span
              className={cn(
                'inline-flex items-center gap-1.5 text-xs font-medium',
                state === 'done' && 'text-emerald-700',
                state === 'doing' && 'text-primary',
                state === 'todo' && 'text-muted-foreground'
              )}
            >
              {state === 'done' ? (
                <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
              ) : (
                <span
                  className={cn(
                    'w-1.5 h-1.5 rounded-full',
                    state === 'doing' ? 'bg-primary' : 'bg-muted-foreground/45'
                  )}
                />
              )}
              {s.name}
            </span>
            {i < STEP_META.length - 1 && (
              <span
                className={cn(
                  'w-5 h-px',
                  stepIndex(s.id) < stepIndex(step) || state === 'done' ? 'bg-emerald-300' : 'bg-border'
                )}
              />
            )}
          </div>
        )
      })}
    </div>
  )
}
