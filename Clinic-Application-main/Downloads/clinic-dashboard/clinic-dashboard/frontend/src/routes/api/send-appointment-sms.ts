import { createClient } from '@supabase/supabase-js'
import { createFileRoute } from '@tanstack/react-router'
import { randomBytes } from 'node:crypto'

function adminClient() {
  return createClient(
    process.env['VITE_SUPABASE_URL'] ?? '',
    process.env['SUPABASE_SERVICE_KEY'] ?? '',
    { auth: { persistSession: false } },
  )
}

function generateToken(): string {
  return randomBytes(32).toString('hex')
}

function formatPhone(phone: string): string {
  // Fast2SMS expects 10-digit Indian number without country code
  return phone.replace(/^\+91/, '').replace(/\D/g, '').slice(-10)
}

async function sendFast2SMS(phone: string, message: string): Promise<void> {
  const apiKey = process.env['FAST2SMS_API_KEY']
  if (!apiKey) {
    console.log(`[SMS demo] To: ${phone}\n${message}`)
    return
  }

  const number = formatPhone(phone)
  console.log(`[SMS] Sending to ${number} via Fast2SMS…`)

  const res = await fetch('https://www.fast2sms.com/dev/bulkV2', {
    method: 'POST',
    headers: {
      authorization: apiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      route: 'q',
      message,
      language: 'english',
      flash: 0,
      numbers: number,
    }),
  })

  // Fast2SMS always returns HTTP 200 — must check body for actual result
  const data = (await res.json()) as { return: boolean; message?: Array<string>; request_id?: string }
  console.log('[SMS] Fast2SMS response:', JSON.stringify(data))

  if (!data.return) {
    throw new Error(`Fast2SMS rejected: ${data.message?.join(', ') ?? 'unknown error'}`)
  }
}

export const Route = createFileRoute('/api/send-appointment-sms')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const body = ((await request.json().catch(() => ({}))) ?? {}) as {
          patient_id?: string
          appointment_id?: string
          patient_name?: string
          patient_phone?: string
          doctor_name?: string
          scheduled_at?: string
          service?: string
        }

        const { patient_id, patient_name, patient_phone, doctor_name, scheduled_at, service } = body

        if (!patient_id || !patient_phone) {
          return Response.json({ error: 'patient_id and patient_phone are required' }, { status: 400 })
        }

        const db = adminClient()
        const token = generateToken()

        // Save token to patient_tokens table
        const { error: tokenErr } = await db.from('patient_tokens').insert({
          token,
          patient_id,
          expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
        })

        if (tokenErr) {
          return Response.json({ error: tokenErr.message }, { status: 500 })
        }

        // Build the tracking URL
        const appUrl = process.env['VITE_APP_URL'] ?? 'http://localhost:3000'
        const trackUrl = `${appUrl}/track?token=${token}`

        // Format appointment date/time
        const apptDate = scheduled_at
          ? new Date(scheduled_at).toLocaleString('en-IN', {
              dateStyle: 'medium',
              timeStyle: 'short',
              timeZone: 'Asia/Kolkata',
            })
          : 'your scheduled time'

        const message =
          `Hi ${patient_name ?? 'there'}! Your appointment with ${doctor_name ?? 'the doctor'} ` +
          `is confirmed for ${apptDate}. ` +
          `Service: ${service ?? 'Consultation'}. ` +
          `Track your appointment & history: ${trackUrl}`

        try {
          await sendFast2SMS(patient_phone, message)
        } catch (err) {
          // SMS failed — don't block the booking, just log
          console.error('[SMS] Failed to send:', err)
          return Response.json({ ok: true, sms: 'failed', token })
        }

        return Response.json({ ok: true, sms: 'sent', token })
      },
    },
  },
})
