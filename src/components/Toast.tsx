import { CheckCircle2, Info, X } from 'lucide-react'
import { useDemo } from '@/store/demo'

/** 悬浮编辑态轻提示：不引起页面布局抖动，自动归零且可手动关闭 */
export default function Toast() {
  const { toast, dismissToast } = useDemo()
  if (!toast) return null

  return (
    <div
      key={toast.id}
      role="status"
      aria-live="polite"
      className="editorial-toast fixed bottom-20 left-1/2 z-50 flex items-center gap-2.5 rounded-lg border border-foreground/15 bg-[#26211b] px-4 py-2.5 text-sm text-[#f8f4ec] shadow-lg max-w-[min(480px,calc(100vw-32px))]"
    >
      {toast.tone === 'info' ? (
        <Info className="w-4 h-4 text-amber-300 shrink-0" />
      ) : (
        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
      )}
      <span className="leading-snug">{toast.text}</span>
      <button
        onClick={dismissToast}
        aria-label="关闭提示"
        className="ml-1 rounded p-1 text-[#f8f4ec]/60 hover:text-[#f8f4ec] hover:bg-white/10 transition-colors shrink-0"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  )
}
