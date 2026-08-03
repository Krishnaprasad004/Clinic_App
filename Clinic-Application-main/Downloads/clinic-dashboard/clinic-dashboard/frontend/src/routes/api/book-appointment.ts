import { createClient } from '@supabase/supabase-js'
import { createFileRoute } from '@tanstack/react-router'

function adminClient() {
  const url = process.env['VITE_SUPABASE_URL'] ?? ''
  const key = process.env['SUPABASE_SERVICE_KEY'] ?? ''
  return createClient(url, key, { auth: { persistSession: false } })
}

interface BookArgs {
  doctor_id: string
  patient_name: string
  patient_phone: string
  scheduled_at: string
  service?: string
}

export const Route = createFileRoute('/api/book-appointment')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (request.headers.get('x-vapi-secret') !== process.env['VAPI_WEBHOOK_SECRET']) {
          return Response.json({ error: 'Unauthorized' }, { status: 401 })
        }

        const raw = (await request.json().catch(() => ({}))) as
          | ({ message?: { toolCallList?: Array<{ id: string; function: { arguments: string } }> } } & Partial<BookArgs>)
          | undefined
        const body = raw ?? {}
        const toolCall = body.message?.toolCallList?.[0]
        const args: BookArgs = toolCall ? (JSON.parse(toolCall.function.arguments) as BookArgs) : (body as BookArgs)

        const { doctor_id, patient_name, patient_phone, scheduled_at, service } = args
        if (!doctor_id || !patient_name || !patient_phone || !scheduled_at) {
          const err = 'Missing required fields: doctor_id, patient_name, patient_phone, scheduled_at'
          if (toolCall) return Response.json({ results: [{ toolCallId: toolCall.id, result: JSON.stringify({ error: err }) }] })
          return Response.json({ error: err }, { status: 400 })
        }

        const db = adminClient()

        // Find or create patient by phone
        const { data: existing } = await db.from('patients').select('id').eq('phone', patient_phone.trim()).maybeSingle()
        let patientId: string

        if (existing) {
          patientId = (existing as { id: string }).id
        } else {
          const initials = patient_name.trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()
          const { data: created, error: pErr } = await db
            .from('patients')
            .insert({ full_name: patient_name.trim(), phone: patient_phone.trim(), initials, tag: 'Hair' })
            .select('id')
            .single()
          if (pErr || !created) {
            const msg = pErr?.message ?? 'Failed to create patient'
            if (toolCall) return Response.json({ results: [{ toolCallId: toolCall.id, result: JSON.stringify({ error: msg }) }] })
            return Response.json({ error: msg }, { status: 500 })
          }
          patientId = (created as { id: string }).id
        }

        // Insert appointment — unique(doctor_id, scheduled_at) prevents double-booking
        const { data: appt, error: apptErr } = await db
          .from('appointments')
          .insert({
            patient_id: patientId,
            doctor_id,
            scheduled_at,
            service: service ?? 'Consultation',
            status: 'Confirmed',
            reason: 'Booked via AI call',
          })
          .select('id')
          .single()

        if (apptErr) {
          const slotTaken = apptErr.code === '23505'
          const msg = slotTaken
            ? 'That slot is already taken. Please call check_availability again to find the next open slot.'
            : apptErr.message
          const result = JSON.stringify({ error: slotTaken ? 'slot_taken' : 'db_error', message: msg })
          if (toolCall) return Response.json({ results: [{ toolCallId: toolCall.id, result }] })
          return Response.json({ error: msg }, { status: slotTaken ? 409 : 500 })
        }

        const apptId = (appt as { id: string }).id
        const displayTime = new Date(scheduled_at).toLocaleString('en-IN', {
          weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
        })
        const result = JSON.stringify({
          success: true,
          appointment_id: apptId,
          message: `Appointment confirmed for ${patient_name} on ${displayTime}.`,
        })
        if (toolCall) return Response.json({ results: [{ toolCallId: toolCall.id, result }] })
        return Response.json({ success: true, appointment_id: apptId })
      },
    },
  },
})
