import { createFileRoute } from '@tanstack/react-router'
import { Bot, CalendarClock, TrendingUp, UserPlus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Avatar, Card, CardHeader } from '#/components/ui/Card'
// StatCard uses its own markup (not Card) for full visual control
import { PageHeader } from '#/components/ui/PageHeader'
import { StatusBadge } from '#/components/ui/StatusBadge'
import { recentUploads } from '#/data/mock'
import { formatRelative, formatTime } from '#/lib/format'
import { supabase } from '#/lib/supabase'

interface ScheduleRow {
  id: string
  scheduled_at: string
  service: string
  status: string
  doctor_id: string
  patients: { full_name: string } | null
  doctors: { name: string } | null
}

interface DoctorRow {
  id: string
  name: string
  specialty: string
  status: string
  next_free_at: string
  color: string
  initials: string
}

interface CallLog {
  id: string
  created_at: string
  caller_phone: string | null
  duration_seconds: number | null
  summary: string | null
  outcome: string | null
}

export const Route = createFileRoute('/dashboard/')({
  component: OverviewPage,
})

interface StatCardProps {
  icon: React.ComponentType<{ size?: number; className?: string }>
  gradient: string
  pingColor: string
  blobColor: string
  label: string
  value: number | string
  sub: string
}

function useCountUp(target: number | string, duration = 900) {
  const [display, setDisplay] = useState<number | string>(typeof target === 'number' ? 0 : target)
  const frameRef = useRef<number | null>(null)

  useEffect(() => {
    if (typeof target !== 'number') { setDisplay(target); return }
    const start = performance.now()
    const from = 0
    function tick(now: number) {
      const progress = Math.min((now - start) / duration, 1)
      const eased = 1 - Math.pow(1 - progress, 3)
      setDisplay(Math.round(from + ((target as number) - from) * eased))
      if (progress < 1) frameRef.current = requestAnimationFrame(tick)
    }
    frameRef.current = requestAnimationFrame(tick)
    return () => { if (frameRef.current) cancelAnimationFrame(frameRef.current) }
  }, [target, duration])

  return display
}

function StatCard({ icon: Icon, gradient, pingColor, blobColor, label, value, sub }: StatCardProps) {
  const displayed = useCountUp(value)
  const settled = value !== '…'

  return (
    <div className="group relative overflow-hidden rounded-2xl border border-line-200 bg-white shadow-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-lg cursor-default">
      {/* decorative background blob */}
      <div className={`pointer-events-none absolute -right-6 -top-6 h-24 w-24 rounded-full opacity-10 blur-2xl transition-all duration-500 group-hover:opacity-20 group-hover:scale-125 ${blobColor}`} />

      <div className="flex items-center gap-4 p-5">
        {/* icon with pulse ring */}
        <div className="relative shrink-0">
          <div className={`flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br shadow-md ${gradient}`}>
            <Icon size={22} className="text-white drop-shadow" />
          </div>
          {settled && (
            <span className={`absolute inset-0 rounded-xl animate-ping opacity-25 ${pingColor}`} />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="text-[10.5px] font-semibold uppercase tracking-widest text-ink-400">{label}</div>
          <div
            key={String(value)}
            className={`text-[28px] font-extrabold leading-tight text-ink-900 ${settled ? 'animate-count-up' : ''}`}
          >
            {displayed}
          </div>
          <div className="text-[11px] text-ink-300">{sub}</div>
        </div>
      </div>
    </div>
  )
}

function OverviewPage() {
  const [apptToday, setApptToday] = useState<number | '…'>('…')
  const [newPatients, setNewPatients] = useState<number | '…'>('…')
  const [schedule, setSchedule] = useState<Array<ScheduleRow>>([])
  const [doctorList, setDoctorList] = useState<Array<DoctorRow>>([])
  const [scheduleLoading, setScheduleLoading] = useState(true)
  const [callLogs, setCallLogs] = useState<Array<CallLog>>([])
  const [aiBooked, setAiBooked] = useState<Array<ScheduleRow>>([])

  useEffect(() => {
    const todayStart = new Date()
    todayStart.setHours(0, 0, 0, 0)
    const todayEnd = new Date()
    todayEnd.setHours(23, 59, 59, 999)

    // KPI: appointments today count
    void supabase
      .from('appointments')
      .select('id', { count: 'exact', head: true })
      .gte('scheduled_at', todayStart.toISOString())
      .lte('scheduled_at', todayEnd.toISOString())
      .then(({ count }) => setApptToday(count ?? 0))

    // KPI: new patients this week
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
    void supabase
      .from('patients')
      .select('id', { count: 'exact', head: true })
      .gte('created_at', weekAgo.toISOString())
      .then(({ count }) => setNewPatients(count ?? 0))

    // Today's schedule with patient + doctor names
    void supabase
      .from('appointments')
      .select('id, scheduled_at, service, status, doctor_id, patients(full_name), doctors(name)')
      .gte('scheduled_at', todayStart.toISOString())
      .lte('scheduled_at', todayEnd.toISOString())
      .order('scheduled_at', { ascending: true })
      .then(({ data }) => {
        setSchedule((data as unknown as Array<ScheduleRow>) ?? [])
        setScheduleLoading(false)
      })

    // Doctors list
    void supabase
      .from('doctors')
      .select('id, name, specialty, status, next_free_at, color, initials')
      .order('name')
      .then(({ data }) => setDoctorList((data as Array<DoctorRow>) ?? []))

    // AI-booked appointments today
    void supabase
      .from('appointments')
      .select('id, scheduled_at, service, doctor_id, patients(full_name), doctors(name)')
      .eq('reason', 'Booked via AI call')
      .gte('scheduled_at', todayStart.toISOString())
      .lte('scheduled_at', todayEnd.toISOString())
      .order('scheduled_at', { ascending: true })
      .then(({ data }) => setAiBooked((data as unknown as Array<ScheduleRow>) ?? []))

    // Recent call logs (initial fetch)
    void supabase
      .from('call_logs')
      .select('id, created_at, caller_phone, duration_seconds, summary, outcome')
      .order('created_at', { ascending: false })
      .limit(8)
      .then(({ data }) => setCallLogs((data as Array<CallLog>) ?? []))

    // Realtime: new call logs appear live
    const callChannel = supabase
      .channel('overview_call_logs')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'call_logs' }, (payload) => {
        setCallLogs((prev) => [payload.new as CallLog, ...prev].slice(0, 8))
      })
      .subscribe()

    return () => { void supabase.removeChannel(callChannel) }
  }, [])

  return (
    <div>
      <PageHeader
        title="Overview"
        description="A snapshot of today's appointments, doctor availability, and AI receptionist activity."
      />

      <div className="mb-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          icon={CalendarClock}
          gradient="from-brand-500 to-brand-600"
          pingColor="bg-brand-500"
          blobColor="bg-brand-500"
          label="Appointments today"
          value={apptToday}
          sub="scheduled for today"
        />
        <StatCard
          icon={Bot}
          gradient="from-success-500 to-[#0d8a5e]"
          pingColor="bg-success-500"
          blobColor="bg-success-500"
          label="Calls handled by AI"
          value={callLogs.length}
          sub="last 24 hours"
        />
        <StatCard
          icon={UserPlus}
          gradient="from-warning-500 to-[#b87200]"
          pingColor="bg-warning-500"
          blobColor="bg-warning-500"
          label="New patients · week"
          value={newPatients}
          sub="registered this week"
        />
        <StatCard
          icon={TrendingUp}
          gradient="from-danger-500 to-[#c42f47]"
          pingColor="bg-danger-500"
          blobColor="bg-danger-500"
          label="Social reach · 7d"
          value="12.4k"
          sub="across all platforms"
        />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Today's schedule" subtitle={`${schedule.length} appointments`} />
          {scheduleLoading ? (
            <div className="py-8 text-center text-sm text-ink-400">Loading…</div>
          ) : schedule.length === 0 ? (
            <div className="py-8 text-center text-sm text-ink-400">No appointments today.</div>
          ) : (
            <div className="flex flex-col">
              {schedule.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-center gap-4 border-t border-line-100 py-3 first:border-t-0"
                >
                  <div className="w-16 shrink-0 text-sm font-semibold text-brand-600">
                    {formatTime(entry.scheduled_at)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13.5px] font-semibold text-ink-900">
                      {entry.patients?.full_name ?? '—'}
                    </div>
                    <div className="truncate text-xs text-ink-400">
                      {entry.service} · {entry.doctors?.name ?? '—'}
                    </div>
                  </div>
                  <StatusBadge status={entry.status} />
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <CardHeader title="Doctor availability" />
          <div className="flex flex-col gap-3.5">
            {(() => {
              const countMap: Record<string, number> = {}
              for (const row of schedule) {
                if (row.doctor_id) countMap[row.doctor_id] = (countMap[row.doctor_id] ?? 0) + 1
              }
              return doctorList.map((doctor) => {
                const count = countMap[doctor.id] ?? 0
                const OVERLOAD = 8
                const BUSY = 5
                const overloaded = count >= OVERLOAD
                const busy = count >= BUSY && !overloaded
                const pct = Math.min(100, Math.round((count / OVERLOAD) * 100))
                const barColor = overloaded ? 'bg-danger-500' : busy ? 'bg-warning-400' : count === 0 ? 'bg-line-200' : 'bg-success-400'
                return (
                  <div key={doctor.id} className="flex items-start gap-3">
                    <Avatar initials={doctor.initials} color={doctor.color} size={36} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="truncate text-[13px] font-semibold text-ink-900">{doctor.name}</div>
                        <div className="shrink-0 flex items-center gap-1.5">
                          {overloaded && (
                            <span className="rounded-full bg-danger-50 px-2 py-0.5 text-[10px] font-bold text-danger-500">
                              Overloaded
                            </span>
                          )}
                          {busy && (
                            <span className="rounded-full bg-warning-50 px-2 py-0.5 text-[10px] font-bold text-warning-500">
                              Busy
                            </span>
                          )}
                          <StatusBadge status={doctor.status} />
                        </div>
                      </div>
                      <div className="truncate text-xs text-ink-400">{doctor.specialty}</div>
                      <div className="mt-1.5 flex items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line-100">
                          <div
                            className={`h-full rounded-full transition-all duration-700 ${barColor}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className={`shrink-0 text-[10.5px] font-semibold ${overloaded ? 'text-danger-500' : busy ? 'text-warning-500' : 'text-ink-400'}`}>
                          {count}/{OVERLOAD}
                        </span>
                      </div>
                    </div>
                  </div>
                )
              })
            })()}
          </div>
        </Card>

        <Card>
          <CardHeader title="Booked by AI today" />
          {aiBooked.length === 0 ? (
            <div className="py-6 text-center text-xs text-ink-400">No AI-booked appointments today.</div>
          ) : (
            <div className="flex flex-col gap-3.5">
              {aiBooked.map((booking) => {
                const name = booking.patients?.full_name ?? '—'
                const initials = name.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase()
                return (
                  <div key={booking.id} className="flex items-center gap-3">
                    <Avatar initials={initials} size={34} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-semibold text-ink-900">{name}</div>
                      <div className="truncate text-xs text-ink-400">
                        {booking.service} · {booking.doctors?.name ?? '—'}
                      </div>
                    </div>
                    <div className="shrink-0 text-xs font-semibold text-brand-600">
                      {formatTime(booking.scheduled_at)}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </Card>

        <Card>
          <CardHeader title="Recent calls" subtitle="Live · Vera AI" />
          {callLogs.length === 0 ? (
            <div className="py-6 text-center text-xs text-ink-400">
              Call logs will appear here after each Vapi call ends.
            </div>
          ) : (
            <div className="flex flex-col">
              {callLogs.map((log) => (
                <div
                  key={log.id}
                  className="flex items-start gap-3 border-t border-line-100 py-2.5 first:border-t-0"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[12.5px] font-semibold text-ink-900">
                      {log.caller_phone ?? 'Browser call'}
                    </div>
                    <div className="truncate text-xs text-ink-400">
                      {log.summary ?? 'No summary'} · {formatRelative(log.created_at)}
                    </div>
                  </div>
                  {log.outcome && <StatusBadge status={log.outcome} />}
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <CardHeader title="Recent record uploads" />
          <div className="flex flex-col gap-3.5">
            {recentUploads.map((upload) => (
              <div key={upload.id} className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-semibold text-ink-900">
                    {upload.patient}
                  </div>
                  <div className="truncate text-xs text-ink-400">{upload.description}</div>
                </div>
                <div className="shrink-0 text-[11px] text-ink-300">
                  {formatRelative(upload.uploaded_at)}
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

    </div>
  )
}
