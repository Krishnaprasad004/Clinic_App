import { createClient } from '@supabase/supabase-js'
import { createServerFn } from '@tanstack/react-start'

// ---------------------------------------------------------------------------
// Supabase clients — server-only, never shipped to the browser bundle
// ---------------------------------------------------------------------------

function anonClient() {
  const url = process.env['VITE_SUPABASE_URL'] ?? ''
  const key = process.env['VITE_SUPABASE_ANON_KEY'] ?? ''
  return createClient(url || 'https://placeholder.supabase.co', key || 'placeholder')
}

function adminClient() {
  const url = process.env['VITE_SUPABASE_URL'] ?? ''
  const key = process.env['SUPABASE_SERVICE_KEY'] ?? ''
  if (!key) throw new Error('SUPABASE_SERVICE_KEY is not set')
  return createClient(url, key, { auth: { persistSession: false } })
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface DoctorSuggestion {
  doctorId: string
  name: string
  specialty: string
  bookedSlots: number
  matchReason: string
}

interface FindInput {
  service: string
  date: string          // YYYY-MM-DD
  preferredTime?: string // HH:MM (unused in ranking, reserved)
}

interface ConfirmInput {
  patientId: string
  doctorId: string
  service: string
  scheduledAt: string   // ISO datetime
  notes?: string
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function inferCategory(serviceText: string): Promise<string> {
  const lower = serviceText.toLowerCase()
  const sb = anonClient()
  const { data } = await sb.from('service_keyword_map').select('keyword, service_category')
  if (!data?.length) return 'general'

  let bestCategory = 'general'
  let bestLen = 0
  for (const row of data as Array<{ keyword: string; service_category: string }>) {
    if (lower.includes(row.keyword) && row.keyword.length > bestLen) {
      bestLen = row.keyword.length
      bestCategory = row.service_category
    }
  }
  return bestCategory
}

// JS getDay() 0=Sun..6=Sat → our schema 0=Mon..5=Sat,6=Sun
function jsDayToSchema(jsDay: number): number {
  return (jsDay + 6) % 7
}

// ---------------------------------------------------------------------------
// findBestDoctor
// ---------------------------------------------------------------------------

export const findBestDoctor = createServerFn({ method: 'GET' })
  .validator((raw: unknown) => raw as FindInput)
  .handler(async ({ data }): Promise<Array<DoctorSuggestion>> => {
    const { service, date } = data
    const sb = anonClient()

    const category = await inferCategory(service)
    const dayOfWeek = jsDayToSchema(new Date(date + 'T12:00:00').getDay())

    // Doctors who handle this category (fall back to 'general')
    let { data: dsRows } = await sb
      .from('doctor_services')
      .select('doctor_id')
      .eq('service_category', category)

    if (!dsRows?.length && category !== 'general') {
      const res = await sb
        .from('doctor_services')
        .select('doctor_id')
        .eq('service_category', 'general')
      dsRows = res.data
    }

    if (!dsRows?.length) return []
    const eligibleIds: string[] = (dsRows as Array<{ doctor_id: string }>).map((r) => r.doctor_id)

    // Doctors who work that day
    const { data: schedRows } = await sb
      .from('doctor_schedule_config')
      .select('doctor_id')
      .eq('day_of_week', dayOfWeek)
      .in('doctor_id', eligibleIds)

    let workingIds: string[] = (schedRows as Array<{ doctor_id: string }> ?? []).map((r) => r.doctor_id)
    if (!workingIds.length) return []

    // Remove doctors on leave
    const { data: leaveRows } = await sb
      .from('doctor_leave')
      .select('doctor_id')
      .eq('leave_date', date)
      .in('doctor_id', workingIds)

    const onLeave = new Set((leaveRows as Array<{ doctor_id: string }> ?? []).map((r) => r.doctor_id))
    workingIds = workingIds.filter((id) => !onLeave.has(id))
    if (!workingIds.length) return []

    // Count existing appointments on that date per doctor
    const dateStart = new Date(date + 'T00:00:00').toISOString()
    const dateEnd   = new Date(date + 'T23:59:59').toISOString()

    const { data: apptRows } = await sb
      .from('appointments')
      .select('doctor_id')
      .in('doctor_id', workingIds)
      .gte('scheduled_at', dateStart)
      .lte('scheduled_at', dateEnd)

    const bookingCount: Record<string, number> = {}
    for (const id of workingIds) bookingCount[id] = 0
    for (const row of apptRows as Array<{ doctor_id: string }> ?? []) {
      bookingCount[row.doctor_id] = (bookingCount[row.doctor_id] ?? 0) + 1
    }

    // Fetch doctor details
    const { data: doctorRows } = await sb
      .from('doctors')
      .select('id, name, specialty')
      .in('id', workingIds)

    if (!doctorRows?.length) return []

    return (doctorRows as Array<{ id: string; name: string; specialty: string }>)
      .map((d) => ({
        doctorId: d.id,
        name: d.name,
        specialty: d.specialty,
        bookedSlots: bookingCount[d.id] ?? 0,
        matchReason: `${category} specialist · ${bookingCount[d.id] ?? 0} appts today`,
      }))
      .sort((a, b) => a.bookedSlots - b.bookedSlots)
      .slice(0, 3)
  })

// ---------------------------------------------------------------------------
// confirmBooking  (uses service key to bypass RLS)
// ---------------------------------------------------------------------------

export const confirmBooking = createServerFn({ method: 'POST' })
  .validator((raw: unknown) => raw as ConfirmInput)
  .handler(async ({ data }): Promise<{ appointmentId: string }> => {
    const { patientId, doctorId, service, scheduledAt, notes } = data
    const sb = adminClient()

    const { data: inserted, error } = await sb
      .from('appointments')
      .insert({
        patient_id: patientId,
        doctor_id: doctorId,
        service,
        scheduled_at: scheduledAt,
        status: 'Booked by AI',
        reason: service,
        notes: notes ?? null,
      })
      .select('id')
      .single()

    if (error) throw new Error(error.message)
    return { appointmentId: (inserted as { id: string }).id }
  })
