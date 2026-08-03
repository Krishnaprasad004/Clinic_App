import type { ReactNode } from 'react'

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string
  subtitle: string
  children: ReactNode
  footer?: ReactNode
}) {
  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 to-brand-600 text-xl font-bold text-white">
            V
          </div>
          <h1 className="text-[20px] font-semibold text-ink-900">{title}</h1>
          <p className="mt-1 text-sm text-ink-400">{subtitle}</p>
        </div>

        <div className="rounded-2xl border border-line-200 bg-white p-6 shadow-[0_1px_2px_rgba(20,20,43,0.04)]">
          {children}
        </div>

        {footer ? <div className="mt-5 text-center text-xs text-ink-400">{footer}</div> : null}
      </div>
    </div>
  )
}
