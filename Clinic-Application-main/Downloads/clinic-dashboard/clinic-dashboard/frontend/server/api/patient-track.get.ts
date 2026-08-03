import { createClient } from '@supabase/supabase-js'
import { defineEventHandler, getQuery, setResponseStatus } from 'h3'

function adminClient() {
  return createClient(
    process.env['VITE_SUPABASE_URL'] ?? '',
    process.env['SUPABASE_SERVICE_KEY'] ?? '',
    { auth: { persistSession: false } },
  )
}

export default defineEventHandler(async (event) => {
  const { token } = getQuery(event) as { token?: string }

  if (!token) {
    setResponseStatus(event, 400, 'Bad Request')
    return { error: 'token is required' }
  }

  const db = adminClient()

  // Validate token and get patient_id
  const { data: tokenRow, error: tokenErr } = await db
    .from('patient_tokens')
    .select('patient_id, expires_at')
    .eq('token', token)
    .maybeSingle()

  if (tokenErr || !tokenRow) {
    setResponseStatus(event, 404, 'Not Found')
    return { error: 'Invalid or expired link' }
  }

  if (new Date(tokenRow.expires_at) < new Date()) {
    setResponseStatus(event, 410, 'Gone')
    return { error: 'This link has expired. Please contact the clinic for a new one.' }
  }

  // Update last_used_at
  await db
    .from('patient_tokens')
    .update({ last_used_at: new Date().toISOString() })
    .eq('token', token)

  const patientId = tokenRow.patient_id

  // Fetch patient info
  const { data: patient } = await db
    .from('patients')
    .select('id, full_name, phone, age, tag')
    .eq('id', patientId)
    .maybeSingle()

  // Fetch appointments (upcoming + past)
  const { data: appointments } = await db
    .from('appointments')
    .select('id, scheduled_at, service, status, reason, notes, doctors(name, specialty)')
    .eq('patient_id', patientId)
    .order('scheduled_at', { ascending: false })

  // Fetch medical history
  const { data: history } = await db
    .from('medical_history')
    .select('id, visit_date, diagnosis, medications, source, doctors(name)')
    .eq('patient_id', patientId)
    .order('visit_date', { ascending: false })

  return {
    patient,
    appointments: appointments ?? [],
    history: history ?? [],
  }
})
