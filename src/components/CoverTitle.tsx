import { cn } from '@/lib/utils'

interface CoverTitleProps {
  title: string
  /** sm: 作品制作封面候选卡 | md: 首页主卡 | lg: PDF 预览大图 */
  size?: 'sm' | 'md' | 'lg'
  /** 仅桌面端竖排（如首页主卡移动端横排、桌面端竖排） */
  responsiveVertical?: boolean
  className?: string
}

function splitBookTitle(raw: string): { main: string; sub?: string } {
  const clean = raw.trim()
  const idx = clean.search(/[：:]/)
  if (idx > 0 && idx < clean.length - 1) {
    return {
      main: clean.slice(0, idx).trim(),
      sub: clean.slice(idx + 1).trim(),
    }
  }
  return { main: clean }
}

export function CoverTitle({
  title,
  size = 'md',
  responsiveVertical = false,
  className,
}: CoverTitleProps) {
  const { main, sub } = splitBookTitle(title)
  const mainLen = main.length

  const verticalCls = responsiveVertical ? 'sm:writing-vertical' : 'writing-vertical'

  const outerBoundCls =
    size === 'sm'
      ? 'max-h-[86%]'
      : size === 'lg'
        ? 'max-h-[230px]'
        : 'sm:max-h-[184px]'

  const mainSizeCls =
    size === 'sm'
      ? mainLen <= 5
        ? 'text-[17px] tracking-[0.2em]'
        : mainLen <= 8
          ? 'text-[15px] tracking-[0.13em]'
          : 'text-sm tracking-[0.08em]'
      : size === 'lg'
        ? mainLen > 8
          ? 'text-xl tracking-[0.14em]'
          : 'text-2xl tracking-[0.24em]'
        : mainLen <= 5
          ? 'text-xl tracking-[0.24em]'
          : mainLen <= 8
            ? 'text-[19px] tracking-[0.18em]'
            : 'text-base tracking-[0.12em]'

  const subSizeCls =
    size === 'sm'
      ? 'text-[10px] tracking-[0.06em]'
      : size === 'lg'
        ? 'text-xs tracking-[0.12em]'
        : 'text-xs tracking-[0.1em]'

  return (
    <div
      className={cn(
        'relative flex items-center justify-center gap-2 overflow-hidden',
        responsiveVertical ? 'flex-col sm:flex-row-reverse max-w-full' : 'flex-row-reverse max-w-[84%]',
        outerBoundCls,
        className
      )}
    >
      <span
        className={cn(
          verticalCls,
          'font-serif-cn font-bold text-white leading-snug drop-shadow-[0_1px_4px_rgba(0,0,0,0.65)] text-center overflow-hidden',
          mainLen <= 8 ? 'whitespace-nowrap' : 'max-h-full',
          mainSizeCls
        )}
      >
        {main}
      </span>
      {sub && (
        <span
          className={cn(
            verticalCls,
            'max-h-full font-serif-cn font-normal text-white/85 leading-tight drop-shadow-[0_1px_3px_rgba(0,0,0,0.6)] text-center overflow-hidden line-clamp-2 sm:line-clamp-none',
            subSizeCls
          )}
        >
          {sub.length > 14 ? `${sub.slice(0, 13)}…` : sub}
        </span>
      )}
    </div>
  )
}
