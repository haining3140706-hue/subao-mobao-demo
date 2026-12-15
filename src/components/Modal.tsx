import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'

/* ────────────────────────────────────────────────────────────
   统一弹窗：基于原生 <dialog>，内置 Esc 关闭、Tab 焦点锁定、
   aria-modal 与关闭后焦点归还；规避 open 状态切换时重复触发 onClose。
   ──────────────────────────────────────────────────────────── */

interface Props {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  footer?: ReactNode
  width?: number
  bare?: boolean
  dismissible?: boolean
  className?: string
  bodyClassName?: string
  footerClassName?: string
}

export default function Modal({
  open, onClose, title, children, footer, width = 520,
  bare, dismissible = true, className, bodyClassName, footerClassName,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const closingProgrammatically = useRef(false)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (open && !el.open) {
      el.showModal()
    } else if (!open && el.open) {
      closingProgrammatically.current = true
      el.close()
    }
  }, [open])

  const handleNativeClose = () => {
    if (closingProgrammatically.current) {
      closingProgrammatically.current = false
      return
    }
    onClose()
  }

  const onBackdrop = (e: React.MouseEvent<HTMLDialogElement>) => {
    if (!dismissible) return
    if (e.target === ref.current) onClose()
  }

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClose={handleNativeClose}
      onCancel={(e) => { if (!dismissible) e.preventDefault() }}
      onClick={onBackdrop}
      className={cn('demo-dialog', className)}
      style={{ width: `min(${width}px, calc(100vw - 32px))` }}
    >
      {open && (
        <div className="bg-card border border-border rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[86vh]">
          {!bare && (
            <div className="flex items-center justify-between px-6 py-4 border-b shrink-0">
              <h3 className="font-serif-cn font-bold text-lg tracking-tight">{title}</h3>
              {dismissible && (
                <button
                  onClick={onClose}
                  className="w-8 h-8 rounded-md hover:bg-accent text-muted-foreground hover:text-foreground flex items-center justify-center transition-colors"
                  aria-label="关闭"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          )}
          <div className={cn('overflow-y-auto scrollbar-thin', bodyClassName)}>{children}</div>
          {footer && (
            <div className={cn('px-6 py-3.5 border-t bg-secondary/35 flex items-center gap-2.5 justify-end shrink-0', footerClassName)}>
              {footer}
            </div>
          )}
        </div>
      )}
    </dialog>
  )
}
