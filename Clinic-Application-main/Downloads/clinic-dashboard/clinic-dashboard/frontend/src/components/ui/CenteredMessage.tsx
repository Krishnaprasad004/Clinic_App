import type { ComponentType, ReactNode } from 'react'

export function CenteredMessage({
  icon: Icon,
  iconClassName,
  title,
  description,
  action,
}: {
  icon: ComponentType<{ size?: number; className?: string }>
  iconClassName?: string
  title: string
  description?: string
  action?: ReactNode
}) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 px-6 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-line-100">
        <Icon size={22} className={iconClassName ?? 'text-ink-400'} />
      </div>
      <div className="text-[15px] font-semibold text-ink-900">{title}</div>
      {description ? (
        <p className="max-w-sm text-sm text-ink-400">{description}</p>
      ) : null}
      {action}
    </div>
  )
}
