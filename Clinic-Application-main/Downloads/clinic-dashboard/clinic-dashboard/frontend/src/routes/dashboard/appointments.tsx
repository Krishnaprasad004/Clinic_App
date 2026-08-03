import { createFileRoute } from '@tanstack/react-router'
import { Avatar, Card, CardHeader } from '#/components/ui/Card'
import { PageHeader } from '#/components/ui/PageHeader'
import { StatusBadge } from '#/components/ui/StatusBadge'
import { doctors, scheduleToday } from '#/data/mock'
import { formatTime } from '#/lib/format'

export const Route = createFileRoute('/dashboard/appointments')({
  component: AppointmentsPage,
})

function AppointmentsPage() {
  return (
    <div>
      <PageHeader
        title="Appointments"
        description={`Today's full schedule — ${scheduleToday.length} appointments across ${doctors.length} doctors.`}
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.5fr_1fr]">
        <Card>
          <CardHeader title="Day schedule" />
          <div className="flex flex-col">
            {scheduleToday.map((entry) => (
              <div
                key={entry.id}
                className="flex items-center gap-4 border-t border-line-100 py-3.5 first:border-t-0"
              >
                <div className="w-16 shrink-0 text-sm font-semibold text-brand-600">
                  {formatTime(entry.scheduled_at)}
                </div>
                <div className="h-9 w-[3px] shrink-0 rounded-full bg-line-200" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13.5px] font-semibold text-ink-900">
                    {entry.patient}
                  </div>
                  <div className="truncate text-xs text-ink-400">
                    {entry.service} · {entry.doctor}
                  </div>
                </div>
                <StatusBadge status={entry.status} />
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader title="Doctor availability" />
          <div className="flex flex-col gap-4">
            {doctors.map((doctor) => (
              <div key={doctor.id} className="flex items-center gap-3">
                <Avatar initials={doctor.initials} color={doctor.color} size={40} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-semibold text-ink-900">
                    {doctor.name}
                  </div>
                  <div className="truncate text-xs text-ink-400">{doctor.specialty}</div>
                </div>
                <div className="shrink-0 text-right">
                  <StatusBadge status={doctor.status} />
                  <div className="mt-1 text-[11px] text-ink-300">
                    free {formatTime(doctor.next_free_at)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  )
}
