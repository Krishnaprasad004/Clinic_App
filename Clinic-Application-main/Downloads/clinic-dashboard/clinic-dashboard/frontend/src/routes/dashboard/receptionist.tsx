import { createFileRoute } from '@tanstack/react-router'
import Vapi from '@vapi-ai/web'
import clsx from 'clsx'
import {
  Bot,
  CheckCircle2,
  Headset,
  ListChecks,
  Mic,
  MicOff,
  Phone,
  PhoneIncoming,
  PhoneOff,
  RotateCcw,
  Sparkles,
  UserPlus,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Avatar, Card, CardHeader } from '#/components/ui/Card'
import { PageHeader } from '#/components/ui/PageHeader'
import { StatusBadge } from '#/components/ui/StatusBadge'
import { callTranscript } from '#/data/mock'
import { formatRelative, formatTime } from '#/lib/format'
import type { CallState, RealtimeVoiceClient, TranscriptLine } from '#/lib/realtimeVoiceClient'
import { createRealtimeVoiceClient } from '#/lib/realtimeVoiceClient'
import { S2S_TOOL_SCHEMAS, VERA_SYSTEM_PROMPT } from '#/lib/s2sTools'
import { defaultExecuteToolCall } from '#/lib/s2sToolCall'
import { supabase } from '#/lib/supabase'
import type { DoctorSuggestion } from '#/server/doctor-assignment'
import { findBestDoctor } from '#/server/doctor-assignment'

export const Route = createFileRoute('/dashboard/receptionist')({
  component: ReceptionistPage,
})

interface CallLog {
  id: string
  created_at: string
  caller_phone: string | null
  duration_seconds: number | null
  summary: string | null
  outcome: string | null
}

interface AiBooking {
  id: string
  scheduled_at: string
  service: string
  patients: { full_name: string } | null
  doctors: { name: string } | null
}

const VAPI_PUBLIC_KEY   = import.meta.env['VITE_VAPI_PUBLIC_KEY']   as string | undefined
const VAPI_ASSISTANT_ID = import.meta.env['VITE_VAPI_ASSISTANT_ID'] as string | undefined
const VAPI_PHONE_NUMBER = import.meta.env['VITE_VAPI_PHONE_NUMBER'] as string | undefined
const S2S_WS_URL        = import.meta.env['VITE_S2S_WS_URL']        as string | undefined

// ---------------------------------------------------------------------------
// Walk-in Booking Form
// ---------------------------------------------------------------------------

interface DoctorOption { id: string; name: string; specialty: string }
interface PatientOption { id: string; full_name: string; phone: string }

const inputClass =
  'w-full rounded-xl border border-line-200 bg-line-100/40 px-3.5 py-2.5 text-sm text-ink-900 outline-none focus:border-brand-500 focus:bg-white transition-colors'
const labelClass = 'mb-1.5 block text-xs font-semibold text-ink-700'

function WalkInBookingForm() {
  const [mode, setMode] = useState<'new' | 'existing'>('new')

  // new patient fields
  const [fullName, setFullName]   = useState('')
  const [phone, setPhone]         = useState('')
  const [age, setAge]             = useState('')
  const [tag, setTag]             = useState<'Hair' | 'Skin'>('Hair')

  // existing patient search
  const [search, setSearch]           = useState('')
  const [searchResults, setSearchResults] = useState<Array<PatientOption>>([])
  const [selectedPatient, setSelectedPatient] = useState<PatientOption | null>(null)
  const [searching, setSearching]     = useState(false)

  // appointment fields
  const [doctors, setDoctors]   = useState<Array<DoctorOption>>([])
  const [doctorId, setDoctorId] = useState('')
  const [service, setService]   = useState('')
  const [date, setDate]         = useState('')
  const [time, setTime]         = useState('')
  const [notes, setNotes]       = useState('')

  // AI suggestion
  const [suggestions, setSuggestions]       = useState<Array<DoctorSuggestion>>([])
  const [suggestLoading, setSuggestLoading] = useState(false)
  const [suggestError, setSuggestError]     = useState<string | null>(null)
  const [aiPicked, setAiPicked]             = useState<DoctorSuggestion | null>(null)

  // submission
  const [submitting, setSubmitting] = useState(false)
  const [error, setError]           = useState<string | null>(null)
  const [success, setSuccess]       = useState<{ name: string; service: string } | null>(null)

  useEffect(() => {
    void supabase
      .from('doctors')
      .select('id, name, specialty')
      .order('name')
      .then(({ data }) => {
        const rows: Array<DoctorOption> = data ?? []
        setDoctors(rows)
        setDoctorId(rows[0]?.id ?? '')
      })
  }, [])

  useEffect(() => {
    if (mode === 'new') { setSelectedPatient(null); setSearch('') }
  }, [mode])

  async function handleSearch(value: string) {
    setSearch(value)
    setSelectedPatient(null)
    if (value.trim().length < 2) { setSearchResults([]); return }
    setSearching(true)
    const { data } = await supabase
      .from('patients')
      .select('id, full_name, phone')
      .or(`full_name.ilike.%${value}%,phone.ilike.%${value}%`)
      .limit(6)
    setSearchResults((data as Array<PatientOption>) ?? [])
    setSearching(false)
  }

  async function handleAiSuggest() {
    if (!service.trim() || !date) {
      setSuggestError('Fill in service and date first.')
      return
    }
    setSuggestLoading(true)
    setSuggestError(null)
    setSuggestions([])
    setAiPicked(null)
    try {
      const results = await findBestDoctor({ data: { service, date } })
      setSuggestions(results)
      if (!results.length) setSuggestError('No available doctors found for that date.')
    } catch (err) {
      setSuggestError(err instanceof Error ? err.message : 'AI suggest failed.')
    } finally {
      setSuggestLoading(false)
    }
  }

  function pickAiDoctor(s: DoctorSuggestion) {
    setAiPicked(s)
    setDoctorId(s.doctorId)
    setSuggestions([])
  }

  function resetForm() {
    setFullName(''); setPhone(''); setAge(''); setTag('Hair')
    setSearch(''); setSearchResults([]); setSelectedPatient(null)
    setService(''); setDate(''); setTime(''); setNotes('')
    setError(null); setSuccess(null)
    setDoctorId(doctors[0]?.id ?? '')
    setSuggestions([]); setSuggestError(null); setAiPicked(null)
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)

    if (!doctorId || !date || !time || !service) {
      setError('Please fill in doctor, service, date and time.')
      return
    }

    setSubmitting(true)
    let patientId: string

    if (mode === 'new') {
      if (!fullName.trim() || !phone.trim()) {
        setError('Patient name and phone are required.')
        setSubmitting(false)
        return
      }
      const initials = fullName.trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()
      const { data: newPatient, error: patientError } = await supabase
        .from('patients')
        .insert({
          full_name: fullName.trim(),
          phone: phone.trim(),
          age: age ? parseInt(age) : null,
          tag,
          initials,
        })
        .select('id')
        .single()
      if (patientError || !newPatient) {
        setError(patientError?.message ?? 'Failed to create patient.')
        setSubmitting(false)
        return
      }
      patientId = newPatient.id as string
    } else {
      if (!selectedPatient) {
        setError('Please search and select a patient.')
        setSubmitting(false)
        return
      }
      patientId = selectedPatient.id
    }

    const scheduledAt = new Date(`${date}T${time}:00`).toISOString()
    const { error: apptError } = await supabase.from('appointments').insert({
      patient_id: patientId,
      doctor_id: doctorId,
      scheduled_at: scheduledAt,
      service,
      status: 'Confirmed',
      notes: notes || null,
      reason: service,
    })

    if (apptError) {
      setError(apptError.message)
      setSubmitting(false)
      return
    }

    // SMS is sent automatically via Supabase database trigger (handle_appointment_sms)
    // when the appointment is inserted with status = 'Confirmed'.

    setSuccess({
      name: mode === 'new' ? fullName.trim() : (selectedPatient?.full_name ?? ''),
      service,
    })
    setSubmitting(false)
  }

  if (success) {
    return (
      <Card>
        <div className="flex flex-col items-center gap-3 py-6 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-success-50">
            <CheckCircle2 size={28} className="text-success-500" />
          </div>
          <div className="text-[15px] font-semibold text-ink-900">Appointment booked</div>
          <p className="max-w-xs text-sm text-ink-400">
            <span className="font-semibold text-ink-700">{success.name}</span> has been registered
            and their <span className="font-semibold text-ink-700">{success.service}</span> appointment
            is confirmed.
          </p>
          <button
            type="button"
            onClick={resetForm}
            className="mt-1 rounded-xl bg-brand-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-600 transition-colors"
          >
            Book another
          </button>
        </div>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader
        title="Walk-in appointment"
        subtitle="Register a patient who came directly to the clinic"
      />

      {/* Mode toggle */}
      <div className="mb-5 flex rounded-xl border border-line-200 p-1">
        {(['new', 'existing'] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMode(m)}
            className={clsx(
              'flex-1 rounded-lg py-2 text-[13px] font-semibold transition-colors',
              mode === m
                ? 'bg-brand-500 text-white shadow-sm'
                : 'text-ink-500 hover:text-ink-900',
            )}
          >
            {m === 'new' ? '+ New patient' : 'Existing patient'}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        {/* ---- Patient section ---- */}
        {mode === 'new' ? (
          <div className="rounded-xl border border-line-200 bg-line-100/30 p-4">
            <div className="mb-3 flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-ink-400">
              <UserPlus size={12} />
              Patient details
            </div>
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <label className={labelClass}>Full name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Ramesh Kumar"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Phone *</label>
                  <input
                    type="tel"
                    required
                    placeholder="98XXXXXXXX"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Age</label>
                  <input
                    type="number"
                    placeholder="e.g. 32"
                    min={1}
                    max={120}
                    value={age}
                    onChange={(e) => setAge(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>
              <div>
                <label className={labelClass}>Category</label>
                <div className="flex gap-2">
                  {(['Hair', 'Skin'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTag(t)}
                      className={clsx(
                        'flex-1 rounded-lg border py-2 text-xs font-semibold transition-colors',
                        tag === t
                          ? t === 'Hair'
                            ? 'border-brand-300 bg-brand-50 text-brand-600'
                            : 'border-success-300 bg-success-50 text-success-500'
                          : 'border-line-200 text-ink-500 hover:border-line-300',
                      )}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="relative">
            <label className={labelClass}>Search patient by name or phone</label>
            <input
              type="text"
              placeholder="Type at least 2 characters…"
              value={selectedPatient ? selectedPatient.full_name : search}
              onChange={(e) => void handleSearch(e.target.value)}
              className={clsx(inputClass, selectedPatient && 'border-success-300 bg-success-50')}
            />
            {searching && (
              <div className="mt-1 px-1 text-xs text-ink-400">Searching…</div>
            )}
            {searchResults.length > 0 && !selectedPatient && (
              <div className="absolute z-10 mt-1 w-full rounded-xl border border-line-200 bg-white shadow-lg">
                {searchResults.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => { setSelectedPatient(p); setSearchResults([]) }}
                    className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left hover:bg-brand-50 first:rounded-t-xl last:rounded-b-xl"
                  >
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-100 text-[11px] font-bold text-brand-600">
                      {p.full_name[0]}
                    </div>
                    <div>
                      <div className="text-[13px] font-semibold text-ink-900">{p.full_name}</div>
                      <div className="text-xs text-ink-400">{p.phone}</div>
                    </div>
                  </button>
                ))}
              </div>
            )}
            {selectedPatient && (
              <div className="mt-1 flex items-center gap-1.5 text-xs text-success-500">
                <CheckCircle2 size={12} />
                Selected: {selectedPatient.full_name} · {selectedPatient.phone}
                <button
                  type="button"
                  onClick={() => { setSelectedPatient(null); setSearch('') }}
                  className="ml-1 underline text-ink-400 hover:text-ink-700"
                >
                  change
                </button>
              </div>
            )}
          </div>
        )}

        {/* ---- Appointment section ---- */}
        <div className="rounded-xl border border-line-200 bg-line-100/30 p-4">
          <div className="mb-3 text-[11px] font-bold uppercase tracking-wider text-ink-400">
            Appointment details
          </div>
          <div className="flex flex-col gap-3">
            {/* Doctor selection — manual or AI-assisted */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className={labelClass} style={{ marginBottom: 0 }}>Doctor *</label>
                {!aiPicked && (
                  <button
                    type="button"
                    onClick={() => void handleAiSuggest()}
                    disabled={suggestLoading}
                    className="flex items-center gap-1 rounded-lg border border-brand-200 bg-brand-50 px-2 py-1 text-[11px] font-semibold text-brand-600 transition-colors hover:bg-brand-100 disabled:opacity-50"
                  >
                    <Sparkles size={11} />
                    {suggestLoading ? 'Finding…' : 'AI suggest'}
                  </button>
                )}
                {aiPicked && (
                  <button
                    type="button"
                    onClick={() => { setAiPicked(null); setDoctorId(doctors[0]?.id ?? '') }}
                    className="text-[11px] text-ink-400 underline hover:text-ink-700"
                  >
                    pick manually
                  </button>
                )}
              </div>

              {/* AI suggestion results */}
              {suggestions.length > 0 && (
                <div className="mb-2 flex flex-col gap-1.5">
                  {suggestions.map((s, i) => (
                    <button
                      key={s.doctorId}
                      type="button"
                      onClick={() => pickAiDoctor(s)}
                      className="flex w-full items-center gap-3 rounded-xl border border-line-200 bg-white px-3 py-2.5 text-left transition-colors hover:border-brand-300 hover:bg-brand-50"
                    >
                      <div className={clsx(
                        'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold',
                        i === 0 ? 'bg-brand-500 text-white' : 'bg-line-200 text-ink-500',
                      )}>
                        {i + 1}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13px] font-semibold text-ink-900">{s.name}</div>
                        <div className="truncate text-[11px] text-ink-400">{s.matchReason}</div>
                      </div>
                      <span className="shrink-0 text-[11px] font-semibold text-brand-600">Select →</span>
                    </button>
                  ))}
                </div>
              )}

              {suggestError && (
                <div className="mb-2 text-[11px] text-danger-500">{suggestError}</div>
              )}

              {/* Show AI pick badge or manual dropdown */}
              {aiPicked ? (
                <div className="flex items-center gap-2 rounded-xl border border-brand-200 bg-brand-50 px-3 py-2.5">
                  <Bot size={15} className="shrink-0 text-brand-500" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-semibold text-ink-900">{aiPicked.name}</div>
                    <div className="truncate text-[11px] text-ink-400">{aiPicked.matchReason}</div>
                  </div>
                  <CheckCircle2 size={14} className="shrink-0 text-brand-500" />
                </div>
              ) : (
                <select
                  value={doctorId}
                  onChange={(e) => setDoctorId(e.target.value)}
                  className={inputClass}
                >
                  {doctors.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} — {d.specialty}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div>
              <label className={labelClass}>Service / reason *</label>
              <input
                type="text"
                required
                placeholder="e.g. Hair loss consultation"
                value={service}
                onChange={(e) => setService(e.target.value)}
                className={inputClass}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>Date *</label>
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Time *</label>
                <input
                  type="time"
                  required
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>
            <div>
              <label className={labelClass}>
                Notes <span className="font-normal text-ink-300">(optional)</span>
              </label>
              <textarea
                rows={2}
                placeholder="Any additional notes for the doctor…"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-danger-50 bg-danger-50 px-3 py-2.5 text-xs text-danger-500">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="rounded-xl bg-brand-500 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {submitting ? 'Saving…' : 'Confirm walk-in appointment'}
        </button>
      </form>
    </Card>
  )
}

// ---------------------------------------------------------------------------
// Main page
// ---------------------------------------------------------------------------

function ReceptionistPage() {
  const [afterHours, setAfterHours] = useState(true)

  // Call state (drives both the Vapi path and the local speech-to-speech path)
  const vapiRef       = useRef<InstanceType<typeof Vapi> | null>(null)
  const realtimeRef   = useRef<RealtimeVoiceClient | null>(null)
  const callStartRef  = useRef<number>(0)
  const bookingRef    = useRef<{ appointmentId: string | null; outcome: string }>({ appointmentId: null, outcome: 'other' })
  const transcriptRef = useRef<HTMLDivElement>(null)
  const [callState,  setCallState]  = useState<CallState>('idle')
  const [transcript, setTranscript] = useState<Array<TranscriptLine>>([])
  const [callError,  setCallError]  = useState<string | null>(null)
  const [isMuted,    setIsMuted]    = useState(false)

  // Demo simulation state (used when neither the local pipeline nor Vapi is configured)
  const [demoCount, setDemoCount] = useState(0)

  // Real data
  const [callLogs,   setCallLogs]   = useState<Array<CallLog>>([])
  const [aiBookings, setAiBookings] = useState<Array<AiBooking>>([])

  const isConfigured = Boolean(S2S_WS_URL) || Boolean(VAPI_PUBLIC_KEY && VAPI_ASSISTANT_ID)

  // Demo simulation: play back mock transcript line by line
  useEffect(() => {
    if (callState !== 'active' || isConfigured) return
    if (demoCount >= callTranscript.length) {
      const t = setTimeout(() => setCallState('done'), 700)
      return () => clearTimeout(t)
    }
    const t = setTimeout(() => {
      const msg = callTranscript[demoCount]
      if (msg) setTranscript((prev) => [...prev, { speaker: msg.speaker as 'ai' | 'caller', text: msg.text }])
      setDemoCount((c) => c + 1)
    }, 1400)
    return () => clearTimeout(t)
  }, [callState, demoCount, isConfigured])

  // Scroll transcript to bottom on new lines
  useEffect(() => {
    transcriptRef.current?.scrollTo({ top: transcriptRef.current.scrollHeight, behavior: 'smooth' })
  }, [transcript])

  // Fetch recent call logs (Realtime subscription)
  useEffect(() => {
    const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0)

    void supabase
      .from('call_logs')
      .select('id, created_at, caller_phone, duration_seconds, summary, outcome')
      .order('created_at', { ascending: false })
      .limit(10)
      .then(({ data }) => setCallLogs((data as Array<CallLog>) ?? []))

    const channel = supabase
      .channel('call_logs_receptionist')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'call_logs' }, (payload) => {
        setCallLogs((prev) => [payload.new as CallLog, ...prev].slice(0, 10))
      })
      .subscribe()

    return () => { void supabase.removeChannel(channel) }
  }, [])

  // Fetch AI-booked appointments today
  useEffect(() => {
    const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0)
    const todayEnd   = new Date(); todayEnd.setHours(23, 59, 59, 999)
    void supabase
      .from('appointments')
      .select('id, scheduled_at, service, patients(full_name), doctors(name)')
      .eq('reason', 'Booked via AI call')
      .gte('scheduled_at', todayStart.toISOString())
      .lte('scheduled_at', todayEnd.toISOString())
      .order('scheduled_at', { ascending: true })
      .then(({ data }) => setAiBookings((data as unknown as Array<AiBooking>) ?? []))
  }, [])

  async function trackedExecuteToolCall(name: string, args: Record<string, unknown>) {
    const result = await defaultExecuteToolCall(name, args)
    if (name === 'book_appointment' && (result as { success?: boolean }).success) {
      bookingRef.current = {
        appointmentId: (result as { appointment_id?: string }).appointment_id ?? null,
        outcome: 'booked',
      }
    } else if (name === 'check_availability' && bookingRef.current.outcome !== 'booked') {
      const slots = (result as { available_slots?: Array<unknown> }).available_slots
      if (Array.isArray(slots) && slots.length === 0) bookingRef.current.outcome = 'no_availability'
    }
    return result
  }

  function startBrowserCall() {
    setCallError(null)
    setTranscript([])
    bookingRef.current = { appointmentId: null, outcome: 'other' }

    // Local speech-to-speech pipeline, when configured — takes priority over Vapi/demo
    if (S2S_WS_URL) {
      setCallState('connecting')
      callStartRef.current = Date.now()
      const client = createRealtimeVoiceClient({
        wsUrl: S2S_WS_URL,
        instructions: VERA_SYSTEM_PROMPT,
        tools: S2S_TOOL_SCHEMAS,
        executeToolCall: trackedExecuteToolCall,
        onStateChange: setCallState,
        onTranscript: (line) => setTranscript((prev) => [...prev, line]),
        onError: (message) => { setCallError(message); setCallState('error') },
      })
      realtimeRef.current = client
      void client.start()
      return
    }

    // Demo mode: play simulated transcript when neither pipeline is configured
    if (!VAPI_PUBLIC_KEY || !VAPI_ASSISTANT_ID) {
      setDemoCount(0)
      setCallState('active')
      return
    }

    setCallState('connecting')

    const vapi = new Vapi(VAPI_PUBLIC_KEY)
    vapiRef.current = vapi

    vapi.on('call-start', () => setCallState('active'))

    vapi.on('call-end', () => {
      setCallState('done')
      vapiRef.current = null
    })

    vapi.on('message', (msg: unknown) => {
      const m = msg as { type?: string; transcriptType?: string; role?: string; transcript?: string }
      if (m.type === 'transcript' && m.transcriptType === 'final' && m.transcript) {
        setTranscript((prev) => [...prev, {
          speaker: m.role === 'assistant' ? 'ai' : 'caller',
          text: m.transcript!,
        }])
      }
    })

    vapi.on('error', (err: unknown) => {
      setCallError(String(err))
      setCallState('error')
      vapiRef.current = null
    })

    void vapi.start(VAPI_ASSISTANT_ID)
  }

  function endCall() {
    if (realtimeRef.current) {
      realtimeRef.current.stop()
      realtimeRef.current = null
      setCallState('done')
      const durationSeconds = Math.round((Date.now() - callStartRef.current) / 1000)
      const transcriptText = transcript.map((l) => `${l.speaker}: ${l.text}`).join('\n')
      void fetch('/api/log-s2s-call', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          call_id: crypto.randomUUID(),
          duration_seconds: durationSeconds,
          transcript: transcriptText,
          outcome: bookingRef.current.outcome,
          appointment_id: bookingRef.current.appointmentId,
        }),
      })
      return
    }
    vapiRef.current?.stop()
    vapiRef.current = null
    setCallState('done')
  }

  function toggleMute() {
    const next = !isMuted
    if (realtimeRef.current) {
      realtimeRef.current.setMuted(next)
      setIsMuted(next)
      return
    }
    if (!vapiRef.current) return
    vapiRef.current.setMuted(next)
    setIsMuted(next)
  }

  function resetCall() {
    realtimeRef.current?.stop()
    realtimeRef.current = null
    vapiRef.current?.stop()
    vapiRef.current = null
    setCallState('idle')
    setTranscript([])
    setCallError(null)
    setIsMuted(false)
    setDemoCount(0)
    bookingRef.current = { appointmentId: null, outcome: 'other' }
  }

  return (
    <div>
      <PageHeader
        title="AI Receptionist"
        description="Book walk-in appointments, or let Vera handle calls automatically via phone or browser."
        action={
          <div className="flex items-center gap-3 rounded-2xl border border-line-200 bg-white px-4 py-2.5">
            <span className="text-xs font-semibold text-ink-700">After-hours AI cover</span>
            <button
              type="button"
              role="switch"
              aria-checked={afterHours}
              onClick={() => setAfterHours((v) => !v)}
              className={clsx(
                'relative h-5 w-9 rounded-full transition-colors',
                afterHours ? 'bg-brand-500' : 'bg-line-200',
              )}
            >
              <span
                className={clsx(
                  'absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all',
                  afterHours ? 'left-[18px]' : 'left-0.5',
                )}
              />
            </button>
          </div>
        }
      />

      {/* How smart assignment works */}
      <Card className="mb-5">
        <div className="flex items-center gap-3 mb-4">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-600">
            <Bot size={17} className="text-white" />
          </div>
          <div>
            <div className="text-sm font-semibold text-ink-900">Smart Doctor Auto-Assignment</div>
            <div className="text-xs text-ink-400">AI picks the best available doctor based on service type and workload</div>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {[
            { icon: Sparkles,   label: 'Detect service type',     desc: 'Keywords in your description are matched to hair, skin, cosmetic, or general categories.' },
            { icon: ListChecks, label: 'Check schedule & leave',  desc: 'Doctors working that day who are not on leave are shortlisted.' },
            { icon: Bot,        label: 'Rank by workload',        desc: 'Shortlisted doctors are ranked by fewest appointments today — least busy wins.' },
          ].map(({ icon: Icon, label, desc }) => (
            <div key={label} className="flex gap-3 rounded-xl border border-line-200 bg-line-100/30 p-3.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50">
                <Icon size={15} className="text-brand-500" />
              </div>
              <div>
                <div className="text-[12px] font-semibold text-ink-900">{label}</div>
                <div className="mt-0.5 text-[11px] leading-relaxed text-ink-400">{desc}</div>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Walk-in booking form */}
        <WalkInBookingForm />

        {/* AI call console */}
        <div className="flex flex-col gap-5">
          <Card padded={false} className="overflow-hidden">
            {/* Header */}
            <div className="flex items-center gap-3 border-b border-line-100 px-5 py-4">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-600">
                <Headset size={17} className="text-white" />
              </div>
              <div className="flex-1">
                <div className="text-sm font-semibold text-ink-900">Live call — Vera AI</div>
                <div className="text-xs text-ink-400">
                  {VAPI_PHONE_NUMBER
                    ? `Phone: ${VAPI_PHONE_NUMBER} · or start a browser call below`
                    : 'Start a browser call to test Vera live'}
                </div>
              </div>
              {callState !== 'idle' && callState !== 'error' && (
                <button
                  type="button"
                  onClick={resetCall}
                  className="flex items-center gap-1.5 rounded-lg border border-line-200 px-3 py-1.5 text-xs font-semibold text-ink-700 hover:border-brand-200 hover:text-brand-600"
                >
                  <RotateCcw size={12} />
                  Reset
                </button>
              )}
            </div>

            {/* Demo mode banner */}
            {!isConfigured && (
              <div className="mx-5 mt-4 rounded-xl border border-brand-100 bg-brand-50 px-3.5 py-2.5 text-xs text-brand-700">
                <span className="font-semibold">Demo mode</span> — click "Start demo call" to watch Vera handle a booking live. Add Vapi keys to .env.local to enable real voice calls.
              </div>
            )}

            <div className="flex min-h-[320px] flex-col p-5">

              {/* IDLE */}
              {callState === 'idle' || callState === 'error' ? (
                <div className="flex flex-1 flex-col items-center justify-center gap-4 py-8 text-center">
                  <div className="flex h-16 w-16 items-center justify-center rounded-full bg-brand-50">
                    <Headset size={28} className="text-brand-500" />
                  </div>
                  <div>
                    <div className="text-base font-semibold text-ink-900">No active call</div>
                    <p className="mt-1 max-w-xs text-sm text-ink-400">
                      Click below to start a live browser call with Vera — she'll handle the conversation and book appointments in real time.
                    </p>
                  </div>
                  {callError && (
                    <div className="max-w-xs rounded-xl border border-danger-100 bg-danger-50 px-3 py-2 text-xs text-danger-600">
                      {callError}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={startBrowserCall}
                    className="flex items-center gap-2 rounded-xl bg-brand-500 px-6 py-3 text-sm font-semibold text-white shadow-[0_6px_16px_rgba(79,70,229,0.3)] transition-colors hover:bg-brand-600"
                  >
                    <Phone size={15} />
                    {isConfigured ? 'Start browser call' : 'Start demo call'}
                  </button>
                </div>
              ) : null}

              {/* CONNECTING */}
              {callState === 'connecting' ? (
                <div className="flex flex-1 flex-col items-center justify-center gap-5 py-8 text-center">
                  <div className="relative flex h-20 w-20 items-center justify-center">
                    <span className="absolute inset-0 animate-ping rounded-full bg-brand-500/30" />
                    <div className="relative flex h-16 w-16 items-center justify-center rounded-full bg-brand-500">
                      <PhoneIncoming size={26} className="text-white" />
                    </div>
                  </div>
                  <div>
                    <div className="text-base font-semibold text-ink-900">Connecting to Vera…</div>
                    <p className="mt-1 text-sm text-ink-400">Allow microphone access when prompted.</p>
                  </div>
                </div>
              ) : null}

              {/* ACTIVE */}
              {callState === 'active' ? (
                <div className="flex flex-1 flex-col gap-3">
                  {/* Live transcript */}
                  <div
                    ref={transcriptRef}
                    className="flex flex-1 flex-col gap-2.5 overflow-y-auto"
                    style={{ maxHeight: 260 }}
                  >
                    {transcript.length === 0 && (
                      <div className="flex justify-start">
                        <div className="flex gap-1.5 rounded-2xl border border-brand-100 bg-brand-50 px-4 py-3.5">
                          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-brand-500" />
                          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-brand-500 [animation-delay:0.2s]" />
                          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-brand-500 [animation-delay:0.4s]" />
                        </div>
                      </div>
                    )}
                    {transcript.map((line, i) => (
                      <div key={i} className={clsx('flex', line.speaker === 'ai' ? 'justify-start' : 'justify-end')}>
                        <div className="max-w-[80%]">
                          <div className={clsx('mb-1 px-1 text-[10.5px] font-bold text-ink-300', line.speaker === 'ai' ? 'text-left' : 'text-right')}>
                            {line.speaker === 'ai' ? 'Vera · AI' : 'You (caller)'}
                          </div>
                          <div className={clsx('rounded-2xl border px-3.5 py-2.5 text-[13px] leading-relaxed text-ink-900', line.speaker === 'ai' ? 'border-brand-100 bg-brand-50' : 'border-line-200 bg-white')}>
                            {line.text}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Call controls */}
                  <div className="flex items-center justify-center gap-3 border-t border-line-100 pt-3">
                    <button
                      type="button"
                      onClick={toggleMute}
                      className={clsx(
                        'flex items-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-semibold transition-colors',
                        isMuted ? 'border-danger-200 bg-danger-50 text-danger-600' : 'border-line-200 text-ink-700 hover:border-line-300',
                      )}
                    >
                      {isMuted ? <MicOff size={13} /> : <Mic size={13} />}
                      {isMuted ? 'Unmute' : 'Mute'}
                    </button>
                    <button
                      type="button"
                      onClick={endCall}
                      className="flex items-center gap-1.5 rounded-xl bg-danger-500 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-danger-600"
                    >
                      <PhoneOff size={13} />
                      End call
                    </button>
                  </div>
                </div>
              ) : null}

              {/* DONE */}
              {callState === 'done' ? (
                <div className="flex flex-1 flex-col gap-3">
                  {transcript.map((line, i) => (
                    <div key={i} className={clsx('flex', line.speaker === 'ai' ? 'justify-start' : 'justify-end')}>
                      <div className="max-w-[80%]">
                        <div className={clsx('mb-1 px-1 text-[10.5px] font-bold text-ink-300', line.speaker === 'ai' ? 'text-left' : 'text-right')}>
                          {line.speaker === 'ai' ? 'Vera · AI' : 'You (caller)'}
                        </div>
                        <div className={clsx('rounded-2xl border px-3.5 py-2.5 text-[13px] leading-relaxed text-ink-900', line.speaker === 'ai' ? 'border-brand-100 bg-brand-50' : 'border-line-200 bg-white')}>
                          {line.text}
                        </div>
                      </div>
                    </div>
                  ))}
                  <div className="mt-1 flex items-center gap-3 rounded-2xl border border-success-50 bg-success-50 p-3.5">
                    <CheckCircle2 size={24} className="shrink-0 text-success-500" />
                    <div>
                      <div className="text-[13.5px] font-semibold text-success-500">
                        {isConfigured ? 'Call ended · logged to Supabase' : 'Demo complete · appointment booked!'}
                      </div>
                      <div className="text-xs text-success-500/80">
                        {isConfigured
                          ? 'Transcript and outcome saved to call_logs.'
                          : 'In production, Vera books this in real time and saves the transcript to Supabase.'}
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          </Card>

          {/* AI-booked appointments today */}
          <Card>
            <CardHeader title="Booked by AI today" subtitle={aiBookings.length ? `${aiBookings.length} appointments` : undefined} />
            {aiBookings.length === 0 ? (
              <div className="py-4 text-center text-xs text-ink-400">No AI-booked appointments today.</div>
            ) : (
              <div className="flex flex-col gap-3">
                {aiBookings.map((booking) => {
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

          {/* Real call logs from Supabase */}
          <Card>
            <CardHeader title="Recent calls" subtitle="Live from Supabase" />
            {callLogs.length === 0 ? (
              <div className="py-4 text-center text-xs text-ink-400">No call logs yet. They'll appear here after each Vapi call ends.</div>
            ) : (
              <div className="flex flex-col">
                {callLogs.map((log) => (
                  <div key={log.id} className="flex items-start gap-3 border-t border-line-100 py-2.5 first:border-t-0">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[12.5px] font-semibold text-ink-900">
                        {log.caller_phone ?? 'Browser call'}
                      </div>
                      <div className="mt-0.5 text-xs text-ink-400 line-clamp-2">
                        {log.summary ?? 'No summary yet'}
                        {log.duration_seconds ? ` · ${log.duration_seconds}s` : ''}
                        {' · '}{formatRelative(log.created_at)}
                      </div>
                    </div>
                    {log.outcome && <StatusBadge status={log.outcome} />}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  )
}
