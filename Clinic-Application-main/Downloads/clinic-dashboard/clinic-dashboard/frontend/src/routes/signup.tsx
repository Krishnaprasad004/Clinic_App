import { Link, createFileRoute } from '@tanstack/react-router'
import { CheckCircle2 } from 'lucide-react'
import { useState } from 'react'
import { AuthShell } from '#/components/AuthShell'
import { SupabaseNotConfiguredBanner } from '#/components/SupabaseNotConfiguredBanner'
import { useAuth } from '#/lib/auth-context'
import { supabase } from '#/lib/supabase'
import type { UserRole } from '#/lib/auth-types'

export const Route = createFileRoute('/signup')({
  component: SignupPage,
})

const inputClass =
  'w-full rounded-xl border border-line-200 bg-line-100/40 px-3.5 py-2.5 text-sm text-ink-900 outline-none focus:border-brand-500 focus:bg-white'

const STAFF_ROLES: Array<{ value: Extract<UserRole, 'front_desk' | 'doctor' | 'admin'>; label: string }> = [
  { value: 'front_desk', label: 'Front desk' },
  { value: 'doctor', label: 'Doctor' },
  { value: 'admin', label: 'Admin' },
]

function SignupPage() {
  const { notConfigured } = useAuth()
  const [fullName, setFullName] = useState('')
  const [role, setRole] = useState<UserRole>('front_desk')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState(false)

  if (notConfigured) return <SupabaseNotConfiguredBanner />

  if (submitted) {
    return (
      <AuthShell title="Request received" subtitle="Vignesh Hair & Skin Clinic">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-success-50">
            <CheckCircle2 size={24} className="text-success-500" />
          </div>
          <p className="text-sm leading-relaxed text-ink-700">
            Your account has been created and is <strong>awaiting admin approval</strong>. You'll
            be able to sign in once a clinic admin approves your request.
          </p>
          <Link to="/login" className="mt-2 text-sm font-semibold text-brand-600">
            Back to sign-in
          </Link>
        </div>
      </AuthShell>
    )
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setSubmitting(true)

    const { data, error: signUpError } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName, role } },
    })

    if (signUpError || !data.user) {
      setError(signUpError?.message ?? 'Could not create your account.')
      setSubmitting(false)
      return
    }

    const { error: profileError } = await supabase.from('profiles').insert({
      id: data.user.id,
      full_name: fullName,
      role,
      status: 'pending',
      email,
    })

    if (profileError) {
      setError(
        `Account created, but the staff profile couldn't be saved (${profileError.message}). ` +
          'This usually means email confirmation is still required on the Supabase project — ' +
          'disable it under Authentication settings, or contact your admin.',
      )
      setSubmitting(false)
      return
    }

    setSubmitted(true)
  }

  return (
    <AuthShell
      title="Request a staff account"
      subtitle="Vignesh Hair & Skin Clinic"
      footer={
        <>
          Already have an account?{' '}
          <Link to="/login" className="font-semibold text-brand-600">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
        <div>
          <label htmlFor="fullName" className="mb-1.5 block text-xs font-semibold text-ink-700">
            Full name
          </label>
          <input
            id="fullName"
            type="text"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className={inputClass}
          />
        </div>

        <div>
          <label htmlFor="role" className="mb-1.5 block text-xs font-semibold text-ink-700">
            Role
          </label>
          <select
            id="role"
            value={role}
            onChange={(e) => setRole(e.target.value as UserRole)}
            className={inputClass}
          >
            {STAFF_ROLES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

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
            minLength={6}
            autoComplete="new-password"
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
          {submitting ? 'Creating account…' : 'Create account'}
        </button>
      </form>
    </AuthShell>
  )
}
