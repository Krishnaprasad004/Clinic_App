import { createClient } from '@supabase/supabase-js'
import { createFileRoute } from '@tanstack/react-router'

function adminClient() {
  const url = process.env['VITE_SUPABASE_URL'] ?? ''
  const key = process.env['SUPABASE_SERVICE_KEY'] ?? ''
  return createClient(url, key, { auth: { persistSession: false } })
}

const SLOT_HOURS = Array.from({ length: 16 }, (_, i) => ({ h: 9 + Math.floor(i / 2), m: (i % 2) * 30 }))
const pad = (n: number) => String(n).padStart(2, '0')

export const Route = createFileRoute('/api/check-availability')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (request.headers.get('x-vapi-secret') !== process.env['VAPI_WEBHOOK_SECRET']) {
          return Response.json({ error: 'Unauthorized' }, { status: 401 })
        }

        const raw = (await request.json().catch(() => ({}))) as {
          message?: { toolCallList?: Array<{ id: string; function: { arguments: string } }> }
          date?: string
          doctor_id?: string
        }

        const body = raw ?? {}
        const toolCall = body.message?.toolCallList?.[0]
        const args = toolCall
          ? (JSON.parse(toolCall.function.arguments) as { date: string; doctor_id?: string })
          : { date: body.date, doctor_id: body.doctor_id }

        const { date, doctor_id } = args
        if (!date) {
          return Response.json({ error: 'date is required' }, { status: 400 })
        }

        const db = adminClient()
        const doctorQ = db.from('doctors').select('id, name, specialty').order('name')
        if (doctor_id) doctorQ.eq('id', doctor_id)
        const { data: doctors } = await doctorQ

        if (!doctors?.length) {
          const empty = JSON.stringify({ available_slots: [] })
          return toolCall
            ? Response.json({ results: [{ toolCallId: toolCall.id, result: empty }] })
            : Response.json({ available_slots: [] })
        }

        const { data: booked } = await db
          .from('appointments')
          .select('doctor_id, scheduled_at')
          .gte('scheduled_at', `${date}T00:00:00`)
          .lte('scheduled_at', `${date}T23:59:59`)
          .in('doctor_id', (doctors as Array<{ id: string }>).map((d) => d.id))

        const bookedSet = new Set(
          (booked ?? []).map(
            (a: { doctor_id: string; scheduled_at: string }) => `${a.doctor_id}|${a.scheduled_at.slice(0, 16)}`,
          ),
        )

        const slots: Array<{ doctor_id: string; doctor_name: string; display_time: string; scheduled_at: string }> = []
        for (const doctor of doctors as Array<{ id: string; name: string }>) {
          for (const { h, m } of SLOT_HOURS) {
            const key = `${doctor.id}|${date}T${pad(h)}:${pad(m)}`
            if (!bookedSet.has(key)) {
              slots.push({
                doctor_id: doctor.id,
                doctor_name: doctor.name,
                display_time: `${h > 12 ? h - 12 : h}:${pad(m)} ${h >= 12 ? 'PM' : 'AM'}`,
                scheduled_at: new Date(`${date}T${pad(h)}:${pad(m)}:00`).toISOString(),
              })
            }
          }
        }

        const result = JSON.stringify({ available_slots: slots.slice(0, 8) })
        return toolCall
          ? Response.json({ results: [{ toolCallId: toolCall.id, result }] })
          : Response.json({ available_slots: slots.slice(0, 8) })
      },
    },
  },
})
