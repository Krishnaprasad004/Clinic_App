import { createClient } from '@supabase/supabase-js'
import { createFileRoute } from '@tanstack/react-router'

function adminClient() {
  const url = process.env['VITE_SUPABASE_URL'] ?? ''
  const key = process.env['SUPABASE_SERVICE_KEY'] ?? ''
  return createClient(url, key, { auth: { persistSession: false } })
}

const VALID_OUTCOMES = ['booked', 'no_availability', 'callback_requested', 'failed', 'other']

interface LogCallBody {
  call_id?: string
  duration_seconds?: number
  transcript?: string
  outcome?: string
  appointment_id?: string
}

/**
 * Logs a completed local speech-to-speech browser call to call_logs, so it
 * shows up in the "Recent calls" panel alongside Vapi calls. caller_phone is
 * intentionally omitted (null) — there's no caller-ID equivalent for a
 * browser call; the existing UI already renders that as "Browser call".
 */
export const Route = createFileRoute('/api/log-s2s-call')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const body = ((await request.json().catch(() => ({}))) ?? {}) as LogCallBody

        const outcome = VALID_OUTCOMES.includes(body.outcome ?? '') ? body.outcome : 'other'

        const db = adminClient()
        const { error } = await db.from('call_logs').upsert(
          {
            call_id: body.call_id ?? null,
            caller_phone: null,
            duration_seconds: body.duration_seconds ?? null,
            transcript: body.transcript || null,
            summary: null,
            outcome,
            appointment_id: body.appointment_id ?? null,
            raw_payload: body,
          },
          { onConflict: 'call_id', ignoreDuplicates: false },
        )

        if (error) {
          return Response.json({ success: false, error: error.message }, { status: 500 })
        }
        return Response.json({ success: true })
      },
    },
  },
})
