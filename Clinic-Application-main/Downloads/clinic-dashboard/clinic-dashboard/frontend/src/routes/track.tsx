import { createFileRoute, useSearch } from '@tanstack/react-router'
import { CalendarClock, CheckCircle2, Clock, FileText, Loader2, XCircle } from 'lucide-react'
import { useEffect, useState } from 'react'
import clsx from 'clsx'
import { supabase } from '#/lib/supabase'

export const Route = createFileRoute('/track')({
  component: TrackPage,
})

interface Doctor { name: string; specialty?: string }
interface Appointment {
  id: string
  scheduled_at: string
  service: string
  status: string
  reason: string | null
  notes: string | null
  doctors: Doctor | null
}
interface HistoryRow {
  id: string
  visit_date: string
  diagnosis: string
  medications: string[]
  source: string
  doctors: Doctor | null
}
interface TrackData {
  patient: { full_name: string; phone: string; tag: string }
  appointments: Appointment[]
  history: HistoryRow[]
}

const STATUS_STYLE: Record<string, string> = {
  Confirmed:    'bg-success-50 text-success-600',
  Pending:      'bg-warning-50 text-warning-600',
  'Booked by AI': 'bg-brand-50 text-brand-600',
  Cancelled:    'bg-danger-50 text-danger-500',
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kolkata',
  })
}

function formatDay(iso: string) {
  return new Date(iso).toLocaleDateString('en-IN', {
    dateStyle: 'medium',
    timeZone: 'Asia/Kolkata',
  })
}

function isUpcoming(iso: string) {
  return new Date(iso) > new Date()
}

function TrackPage() {
  const { token } = useSearch({ from: '/track' }) as { token?: string }
  const [data, setData] = useState<TrackData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!token) {
      setError('No tracking token found in this link. Please use the link from your SMS.')
      setLoading(false)
      return
    }
    async function load() {
      try {
        const { data: json, error: rpcErr } = await supabase.rpc('get_patient_by_token', { p_token: token })
        if (rpcErr) { setError('Unable to load your details. Please try again.'); return }
        const result = json as TrackData & { error?: string }
        if (result.error) { setError(result.error); return }
        setData(result)
      } catch {
        setError('Unable to load your details. Please try again.')
      } finally {
        setLoading(false)
      }
    }
    void load()
  }, [token])

  const upcoming = data?.appointments.filter((a) => isUpcoming(a.scheduled_at)) ?? []
  const past     = data?.appointments.filter((a) => !isUpcoming(a.scheduled_at)) ?? []

  return (
    <div className="min-h-screen bg-line-100/50">
      {/* Header */}
      <header className="border-b border-line-200 bg-white px-5 py-4">
        <div className="mx-auto flex max-w-lg items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-600 text-sm font-bold text-white">
            V
          </div>
          <div>
            <div className="text-[14px] font-bold text-ink-900">Vignesh Hair &amp; Skin Clinic</div>
            <div className="text-[11px] text-ink-400">Patient appointment tracker</div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-lg px-4 py-6">
        {/* Loading */}
        {loading && (
          <div className="flex flex-col items-center gap-3 py-20 text-ink-400">
            <Loader2 size={28} className="animate-spin text-brand-500" />
            <p className="text-sm">Loading your details…</p>
          </div>
        )}

        {/* Error */}
        {!loading && error && (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-danger-50 bg-danger-50 px-6 py-12 text-center">
            <XCircle size={32} className="text-danger-400" />
            <p className="text-[14px] font-semibold text-danger-600">{error}</p>
            <p className="text-xs text-danger-400">Contact the clinic at your registered number for help.</p>
          </div>
        )}

        {/* Content */}
        {!loading && data && (
          <div className="flex flex-col gap-5">
            {/* Patient greeting */}
            <div className="rounded-2xl bg-white px-5 py-4 shadow-sm border border-line-100">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-brand-600 text-base font-bold text-white">
                  {data.patient.full_name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()}
                </div>
                <div>
                  <div className="text-[15px] font-bold text-ink-900">Hi, {data.patient.full_name}!</div>
                  <div className="text-xs text-ink-400">{data.patient.tag} patient · {data.patient.phone}</div>
                </div>
              </div>
            </div>

            {/* Upcoming appointments */}
            <section>
              <div className="mb-2.5 flex items-center gap-2">
                <CalendarClock size={15} className="text-brand-500" />
                <span className="text-[13px] font-bold text-ink-700">Upcoming appointments</span>
              </div>
              {upcoming.length === 0 ? (
                <div className="rounded-2xl border border-line-200 bg-white px-5 py-6 text-center text-sm text-ink-400">
                  No upcoming appointments
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {upcoming.map((appt) => (
                    <div key={appt.id} className="rounded-2xl border border-brand-100 bg-white px-5 py-4 shadow-sm">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-[14px] font-semibold text-ink-900">{appt.service}</div>
                          <div className="mt-0.5 text-[12px] text-ink-400">{appt.doctors?.name ?? '—'}</div>
                          {appt.reason && <div className="mt-1 text-[11px] text-ink-300">{appt.reason}</div>}
                        </div>
                        <span className={clsx('shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold', STATUS_STYLE[appt.status] ?? 'bg-line-100 text-ink-500')}>
                          {appt.status}
                        </span>
                      </div>
                      <div className="mt-3 flex items-center gap-1.5 text-[12px] text-brand-600">
                        <Clock size={12} />
                        {formatDate(appt.scheduled_at)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Past visits */}
            {past.length > 0 && (
              <section>
                <div className="mb-2.5 flex items-center gap-2">
                  <CheckCircle2 size={15} className="text-success-500" />
                  <span className="text-[13px] font-bold text-ink-700">Past visits</span>
                </div>
                <div className="flex flex-col gap-2">
                  {past.map((appt) => (
                    <div key={appt.id} className="rounded-2xl border border-line-100 bg-white px-5 py-3.5">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <div className="text-[13px] font-semibold text-ink-800">{appt.service}</div>
                          <div className="text-[11px] text-ink-400">{appt.doctors?.name ?? '—'} · {formatDay(appt.scheduled_at)}</div>
                        </div>
                        <span className={clsx('shrink-0 rounded-lg px-2 py-0.5 text-[11px] font-semibold', STATUS_STYLE[appt.status] ?? 'bg-line-100 text-ink-500')}>
                          {appt.status}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Medical history / prescriptions */}
            {data.history.length > 0 && (
              <section>
                <div className="mb-2.5 flex items-center gap-2">
                  <FileText size={15} className="text-ink-500" />
                  <span className="text-[13px] font-bold text-ink-700">Prescriptions &amp; history</span>
                </div>
                <div className="flex flex-col gap-3">
                  {data.history.map((row) => (
                    <div key={row.id} className="rounded-2xl border border-line-100 bg-white px-5 py-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-[13px] font-semibold text-ink-900">{row.diagnosis}</div>
                        <div className="shrink-0 text-[11px] text-ink-400">{formatDay(row.visit_date)}</div>
                      </div>
                      <div className="mt-0.5 text-[11px] text-ink-400">{row.doctors?.name ?? '—'}</div>
                      {row.medications && row.medications.length > 0 && (
                        <ul className="mt-3 flex flex-col gap-1">
                          {row.medications.map((med, i) => (
                            <li key={i} className="flex items-start gap-2 text-[12px] text-ink-700">
                              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-400" />
                              {med}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            <p className="text-center text-[11px] text-ink-300">
              This link is personal to you and expires in 30 days.
              <br />For help, call the clinic directly.
            </p>
          </div>
        )}
      </main>
    </div>
  )
}
