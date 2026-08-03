import { AlertTriangle } from 'lucide-react'

export function SupabaseNotConfiguredBanner() {
  return (
    <div className="flex min-h-screen items-center justify-center px-6">
      <div className="max-w-md rounded-2xl border border-warning-50 bg-warning-50 p-6 text-center">
        <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-white">
          <AlertTriangle size={20} className="text-warning-500" />
        </div>
        <div className="text-[14px] font-semibold text-warning-500">
          Supabase isn't connected yet
        </div>
        <p className="mt-2 text-xs leading-relaxed text-ink-500">
          Set <code className="font-mono">VITE_SUPABASE_URL</code> and{' '}
          <code className="font-mono">VITE_SUPABASE_ANON_KEY</code> in your <code>.env</code>{' '}
          file, then restart the dev server to enable sign-in.
        </p>
      </div>
    </div>
  )
}
