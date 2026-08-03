import { Outlet, createFileRoute, useNavigate } from '@tanstack/react-router'
import { Hourglass, Loader2, ShieldAlert } from 'lucide-react'
import { useEffect } from 'react'
import { Sidebar } from '#/components/Sidebar'
import { SupabaseNotConfiguredBanner } from '#/components/SupabaseNotConfiguredBanner'
import { CenteredMessage } from '#/components/ui/CenteredMessage'
import { useAuth } from '#/lib/auth-context'

export const Route = createFileRoute('/dashboard')({
  component: DashboardLayout,
})

// A client-side guard rather than a server `beforeLoad` — the session lives
// in React context (populated from supabase.auth on the client), so there's
// nothing to check yet during the server render.
function DashboardLayout() {
  const navigate = useNavigate()
  const { session, profile, loading, notConfigured } = useAuth()

  useEffect(() => {
    if (loading || notConfigured) return
    if (!session) {
      void navigate({ to: '/login', replace: true })
      return
    }
  }, [loading, notConfigured, session, profile, navigate])

  if (notConfigured) return <SupabaseNotConfiguredBanner />

  if (loading || !session || !profile) {
    return (
      <CenteredMessage icon={Loader2} iconClassName="animate-spin text-brand-500" title="Loading…" />
    )
  }

  if (profile.status === 'pending') {
    return (
      <CenteredMessage
        icon={Hourglass}
        iconClassName="text-warning-500"
        title="Awaiting approval"
        description="Your account has been created but a clinic admin still needs to approve it before you can sign in."
      />
    )
  }

  if (profile.status === 'rejected') {
    return (
      <CenteredMessage
        icon={ShieldAlert}
        iconClassName="text-danger-500"
        title="Access denied"
        description="Your account request was rejected. Contact the clinic admin if you believe this is a mistake."
      />
    )
  }

  return (
    <div className="flex min-h-screen">
      <Sidebar role={profile.role as import('#/lib/role').Role} />
      <main className="flex-1 overflow-y-auto px-8 py-7">
        <Outlet />
      </main>
    </div>
  )
}
