import { createClient } from '@supabase/supabase-js'
import { createFileRoute } from '@tanstack/react-router'

function adminClient() {
  const url = process.env['VITE_SUPABASE_URL'] ?? ''
  const key = process.env['SUPABASE_SERVICE_KEY'] ?? ''
  return createClient(url, key, { auth: { persistSession: false } })
}

function inferOutcome(summary: string): string {
  const s = summary.toLowerCase()
  if (s.includes('booked') || s.includes('confirmed') || s.includes('appointment made')) return 'booked'
  if (s.includes('no availability') || s.includes('no slot') || s.includes('fully booked')) return 'no_availability'
  if (s.includes('call back') || s.includes('callback') || s.includes('will call')) return 'callback_requested'
  if (s.includes('error') || s.includes('failed') || s.includes('unable')) return 'failed'
  return 'other'
}

export const Route = createFileRoute('/api/vapi-webhook')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = request.headers.get('x-vapi-secret') ?? request.headers.get('x-webhook-secret')
        if (secret !== process.env['VAPI_WEBHOOK_SECRET']) {
          return new Response('Unauthorized', { status: 401 })
        }

        const body = ((await request.json().catch(() => ({}))) ?? {}) as Record<string, unknown>

        // Vapi wraps everything under `message`; support both formats
        const msg = (body['message'] as Record<string, unknown>) ?? body
        const msgType = (msg['type'] ?? body['type']) as string | undefined

        if (msgType !== 'end-of-call-report') return new Response('OK')

        const call = msg['call'] as { id?: string; customer?: { number?: string } } | undefined
        const analysis = msg['analysis'] as Record<string, unknown> | undefined
        const artifact = msg['artifact'] as Record<string, unknown> | undefined

        const summary = (msg['summary'] ?? analysis?.['summary'] ?? '') as string
        const transcript = (msg['transcript'] ?? artifact?.['transcript'] ?? '') as string
        const duration = msg['durationSeconds'] as number | undefined

        const db = adminClient()
        await db.from('call_logs').upsert(
          {
            call_id: call?.id ?? null,
            caller_phone: call?.customer?.number ?? null,
            duration_seconds: duration ?? null,
            transcript: transcript || null,
            summary: summary || null,
            outcome: inferOutcome(summary),
            raw_payload: body,
          },
          { onConflict: 'call_id', ignoreDuplicates: false },
        )

        return new Response('OK')
      },
    },
  },
})
