import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { AuthShell } from '#/components/AuthShell'
import { SupabaseNotConfiguredBanner } from '#/components/SupabaseNotConfiguredBanner'
import { useAuth } from '#/lib/auth-context'
import { supabase } from '#/lib/supabase'
import type { Profile } from '#/lib/auth-types'

export const Route = createFileRoute('/login')({
  component: LoginPage,
})

const inputClass =
  'w-full rounded-xl border border-line-200 bg-line-100/40 px-3.5 py-2.5 text-sm text-ink-900 outline-none focus:border-brand-500 focus:bg-white'

function LoginPage() {
  const navigate = useNavigate()
  const { notConfigured } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (notConfigured) return <SupabaseNotConfiguredBanner />

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setSubmitting(true)

    const { data, error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password,
    })

    if (signInError) {
      setError(signInError.message || 'Invalid email or password.')
      setSubmitting(false)
      return
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', data.user.id)
      .maybeSingle<Profile>()

    if (!profile) {
      setError("We couldn't find a staff profile for this account. Contact your admin.")
      await supabase.auth.signOut()
      setSubmitting(false)
      return
    }

    if (profile.role === 'patient') {
      await supabase.auth.signOut()
      setError('This is a patient account. Use the patient sign-in instead.')
      setSubmitting(false)
      return
    }

    if (profile.status === 'pending') {
      await supabase.auth.signOut()
      setError('Your account is awaiting admin approval.')
      setSubmitting(false)
      return
    }

    if (profile.status === 'rejected') {
      await supabase.auth.signOut()
      setError('Your account request was rejected. Contact the clinic admin.')
      setSubmitting(false)
      return
    }

    void navigate({ to: '/dashboard' })
  }

  return (
    <AuthShell
      title="Staff sign-in"
      subtitle="Vignesh Hair & Skin Clinic"
      footer={
        <>
          New staff member?{' '}
          <Link to="/signup" className="font-semibold text-brand-600">
            Request an account
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
        <div>
          <label htmlFor="email" className="mb-1.5 block text-xs font-semibold text-ink-700">
            Email
          </label>
          <input
            id="email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="password" className="mb-1.5 block text-xs font-semibold text-ink-700">
            Password
          </label>
          <input
            id="password"
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={inputClass}
          />
        </div>

        {error ? (
          <div className="rounded-xl border border-danger-50 bg-danger-50 px-3 py-2.5 text-xs text-danger-500">
            {error}
          </div>
        ) : null}

        <button
          type="submit"
          disabled={submitting}
          className="mt-1.5 rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {submitting ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </AuthShell>
  )
}
