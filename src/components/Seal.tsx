import { cn } from '@/lib/utils'

/** 朱砂印章标志：内嵌细边框模拟传统篆刻印边 */
export default function Seal({ size = 36, className }: { size?: number; className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'relative flex items-center justify-center rounded-[5px] bg-primary text-primary-foreground font-serif-cn select-none shrink-0',
        className
      )}
      style={{ width: size, height: size, fontSize: size * 0.54 }}
    >
      <span className="absolute inset-[2.5px] rounded-[3px] border border-primary-foreground/30 pointer-events-none" />
      <span className="relative leading-none">墨</span>
    </div>
  )
}
