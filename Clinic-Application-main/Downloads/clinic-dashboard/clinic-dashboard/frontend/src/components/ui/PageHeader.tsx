import type { ReactNode } from 'react'

export function PageHeader({
  title,
  description,
  action,
}: {
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <div className="mb-6 flex items-end justify-between gap-4">
      <div>
        <h1 className="text-[26px] font-semibold text-ink-900">{title}</h1>
        <p className="mt-1 text-sm text-ink-400">{description}</p>
      </div>
      {action}
    </div>
  )
}
