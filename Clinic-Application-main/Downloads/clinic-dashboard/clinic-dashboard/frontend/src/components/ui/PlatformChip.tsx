import clsx from 'clsx'
import { PLATFORMS_META } from '#/data/types'
import type { Platform } from '#/data/types'

export function PlatformChip({
  platform,
  selected = true,
  onClick,
}: {
  platform: Platform
  selected?: boolean
  onClick?: () => void
}) {
  const meta = PLATFORMS_META[platform]
  const interactive = typeof onClick === 'function'

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!interactive}
      className={clsx(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors',
        interactive ? 'cursor-pointer' : 'cursor-default',
        selected ? 'border-transparent' : 'border-line-200 bg-line-100 text-ink-400',
      )}
      style={selected ? { backgroundColor: `${meta.color}1a`, color: meta.color } : undefined}
    >
      <span
        className="h-3.5 w-3.5 rounded-[5px]"
        style={{ backgroundColor: selected ? meta.color : '#c7c9e0' }}
      />
      {meta.label}
    </button>
  )
}
