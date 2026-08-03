import { createFileRoute } from '@tanstack/react-router'
import { ShieldCheck, ShieldX } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Avatar, Card } from '#/components/ui/Card'
import { CenteredMessage } from '#/components/ui/CenteredMessage'
import { PageHeader } from '#/components/ui/PageHeader'
import { useAuth } from '#/lib/auth-context'
import { supabase } from '#/lib/supabase'
import type { Profile } from '#/lib/auth-types'

export const Route = createFileRoute('/dashboard/approvals')({
  component: ApprovalsPage,
})

const ROLE_LABEL: Record<string, string> = {
  admin: 'Admin',
  front_desk: 'Front desk',
  doctor: 'Doctor',
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/)
  return (parts[0]?.[0] ?? '?').concat(parts[1]?.[0] ?? '').toUpperCase()
}

function ApprovalsPage() {
  const { profile } = useAuth()
  const [pending, setPending] = useState<Array<Profile>>([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)

  useEffect(() => {
    if (profile?.role !== 'admin') return
    let active = true
    setLoading(true)
    void supabase
      .from('profiles')
      .select('*')
      .eq('status', 'pending')
      .neq('role', 'patient')
      .order('created_at', { ascending: true })
      .then(({ data }) => {
        if (!active) return
        setPending(data ?? [])
        setLoading(false)
      })
    return () => {
      active = false
    }
  }, [profile?.role])

  if (profile?.role !== 'admin') {
    return (
      <CenteredMessage
        icon={ShieldX}
        iconClassName="text-danger-500"
        title="Admins only"
        description="Staff approvals are only visible to clinic admins."
      />
    )
  }

  async function decide(id: string, status: 'approved' | 'rejected') {
    setBusyId(id)
    const { error } = await supabase.from('profiles').update({ status }).eq('id', id)
    if (!error) {
      setPending((prev) => prev.filter((row) => row.id !== id))
    }
    setBusyId(null)
  }

  return (
    <div>
      <PageHeader
        title="Staff approvals"
        description="Review and approve new staff sign-ups before they get access to the dashboard."
      />

      <Card padded={false}>
        {loading ? (
          <div className="p-8 text-center text-sm text-ink-400">Loading…</div>
        ) : pending.length === 0 ? (
          <div className="p-8 text-center text-sm text-ink-400">No pending requests.</div>
        ) : (
          <div className="flex flex-col">
            {pending.map((row) => (
              <div
                key={row.id}
                className="flex items-center gap-4 border-t border-line-100 p-4 first:border-t-0"
              >
                <Avatar initials={initialsOf(row.full_name)} size={38} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13.5px] font-semibold text-ink-900">
                    {row.full_name}
                  </div>
                  <div className="truncate text-xs text-ink-400">
                    {ROLE_LABEL[row.role] ?? row.role} · {row.email}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    disabled={busyId === row.id}
                    onClick={() => void decide(row.id, 'approved')}
                    className="flex items-center gap-1.5 rounded-lg bg-success-500 px-3 py-2 text-xs font-semibold text-white transition-colors hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <ShieldCheck size={14} />
                    Approve
                  </button>
                  <button
                    type="button"
                    disabled={busyId === row.id}
                    onClick={() => void decide(row.id, 'rejected')}
                    className="flex items-center gap-1.5 rounded-lg border border-line-200 px-3 py-2 text-xs font-semibold text-ink-700 transition-colors hover:border-danger-500 hover:text-danger-500 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <ShieldX size={14} />
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}
