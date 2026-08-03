import { createHash, timingSafeEqual } from 'node:crypto'
import { createFileRoute } from '@tanstack/react-router'

/**
 * Ozonetel (KooKoo) inbound voice webhook -- AI receptionist over a phone call.
 *
 * Verified against Ozonetel's public KooKoo docs (https://in1-cpaas.ozonetel.com/index.php/kookoo-docs):
 * turn-based XML webhook, NOT a raw audio stream like the Twilio adapter.
 * Ozonetel does its own STT/TTS; we only exchange recognized text and XML
 * instructions. Flow:
 *
 *   1. Call arrives -> Ozonetel GETs this URL with `event=NewCall`, `cid`
 *      (caller's number), `called_number` (dialed number), `sid` (call id).
 *   2. We reply with XML: <playtext> to speak, <recognize> to capture the
 *      caller's next turn.
 *   3. Ozonetel POSTs/GETs back with `event=Recognize` and `data` = the
 *      recognized text. We advance our state machine, ask the next question,
 *      or call our own check-availability/book-appointment routes (reusing
 *      the same internal relay pattern as s2s-tool-call.ts -- this repo's
 *      "don't hand booking logic to a third party" requirement).
 *   4. On confirmation: book via /api/book-appointment, speak the confirmed
 *      time, send an SMS confirmation via Ozonetel's outbound SMS API, hang up.
 *   5. Human fallback: <dial> to HUMAN_FALLBACK_NUMBER if the caller asks for
 *      a human, mentions an emergency, or two consecutive turns go unrecognized.
 *
 * ASSUMPTION FLAGGED: Tamil (`ta-IN`) is used for both <playtext>/<say-as> and
 * <recognize>. Ozonetel's docs confirm Tamil ("TN") for the TTS/say-as side;
 * the <recognize> (speech-input) examples only show en-IN/hi-IN. Marketing
 * material claims broad Tamil support, but this hasn't been confirmed against
 * the actual <recognize> tag with a real call yet -- test this first once you
 * have Ozonetel sandbox credentials.
 *
 * ASSUMPTION FLAGGED: multi-tenant routing by `called_number` is stubbed
 * (logged, not yet used to select a clinic) -- the current schema has no
 * clinics/phone-number mapping table; there's only one clinic. Add that
 * mapping when a second clinic is onboarded.
 *
 * Env vars used:
 *   VITE_APP_URL, VAPI_WEBHOOK_SECRET                  (reused, already set)
 *   SARVAM_API_KEY                                     (conversation reasoning --
 *       Sarvam Chat Completion, verified against docs.sarvam.ai. Sent as an
 *       `api-subscription-key` header, matching this project's existing
 *       sarvam-voice.ts TTS proxy -- ONE Sarvam docs page instead showed
 *       `Authorization: Bearer`, unconfirmed which is right for this specific
 *       endpoint; verify against a real key and switch if it 401s.)
 *   OZONETEL_API_KEY, OZONETEL_SENDER_ID               (outbound SMS)
 *   HUMAN_FALLBACK_NUMBER                              (desk transfer number --
 *       required for <dial> fallback to actually transfer; if unset, fallback
 *       apologizes and hangs up instead of dialing an unconfigured number)
 *   OZONETEL_LLM_MODEL                                 (optional, defaults to sarvam-30b --
 *       "sarvam-30b" or "sarvam-105b" are the only models Sarvam's Chat
 *       Completion endpoint documents accepting)
 *   OZONETEL_WEBHOOK_TOKEN                             (shared secret -- KooKoo has no
 *       request-signing scheme, so configure this as a `?token=...` query param on the
 *       webhook URL entered in Ozonetel's dashboard; requests missing/mismatching it
 *       are rejected. Leave unset only for local testing.)
 *
 * NOTE: Sarvam AI has no telephony/inbound-call capability of its own
 * (verified against docs.sarvam.ai -- their own voice-agent guides pair Sarvam's
 * models with third-party transports like LiveKit/Pipecat). It only replaces
 * the conversation-reasoning call below; Ozonetel remains the thing answering
 * the phone and doing STT/TTS via <recognize>/<playtext>.
 */

const BASE_URL = process.env['VITE_APP_URL'] ?? 'http://localhost:3000'
const WEBHOOK_SECRET = process.env['VAPI_WEBHOOK_SECRET'] ?? ''
const SARVAM_API_KEY = process.env['SARVAM_API_KEY'] ?? ''
const LLM_MODEL = process.env['OZONETEL_LLM_MODEL'] ?? 'sarvam-30b'
// No hardcoded real number in source -- if unset, human-fallback fails safe
// (apologizes + hangs up) instead of silently dialing a baked-in number.
const HUMAN_FALLBACK_NUMBER = process.env['HUMAN_FALLBACK_NUMBER'] ?? ''
const OZONETEL_API_KEY = process.env['OZONETEL_API_KEY'] ?? ''
const OZONETEL_SENDER_ID = process.env['OZONETEL_SENDER_ID'] ?? ''
// KooKoo's webhook has no signature scheme like Twilio's X-Twilio-Signature --
// this shared token is our own mitigation: put it in the URL configured in
// Ozonetel's dashboard (?token=...), reject any request missing/mismatching it.
const OZONETEL_WEBHOOK_TOKEN = process.env['OZONETEL_WEBHOOK_TOKEN'] ?? ''
const LANG = 'ta-IN' // see ASSUMPTION FLAGGED above

const MAX_UNRECOGNIZED_TURNS = 2
const SESSION_TTL_MS = 15 * 60 * 1000
const MAX_CONCURRENT_SESSIONS = 200

// ---------------------------------------------------------------------------
// Session state (in-memory -- single process, matches how the rest of this
// project's local services run; add a shared store if this needs to scale
// across multiple instances).
// ---------------------------------------------------------------------------

type Step = 'GREETING' | 'GOT_NAME' | 'GOT_SERVICE' | 'GOT_DATE' | 'GOT_SLOT_CHOICE' | 'CONFIRMED'

interface SlotOption {
  doctor_id: string
  doctor_name: string
  display_time: string
  scheduled_at: string
}

interface CallSession {
  sid: string
  callerPhone: string
  calledNumber: string
  step: Step
  patientName?: string
  service?: string
  date?: string
  offeredSlots?: Array<SlotOption>
  chosenSlot?: SlotOption
  unrecognizedCount: number
  bookedAppointmentId?: string
  lastActivity: number
}

const sessions = new Map<string, CallSession>()

function sweepStaleSessions(): void {
  const now = Date.now()
  for (const [sid, session] of sessions) {
    if (now - session.lastActivity > SESSION_TTL_MS) sessions.delete(sid)
  }
}

function maskPhone(phone: string): string {
  if (phone.length < 5) return '***'
  return `${phone.slice(0, 3)}***${phone.slice(-2)}`
}

function timingSafeStringEqual(a: string, b: string): boolean {
  // timingSafeEqual throws on length mismatch -- compare against a
  // fixed-length digest of each side instead of the raw (variable-length)
  // strings so a length difference can't short-circuit the comparison.
  return timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest())
}

// ---------------------------------------------------------------------------
// XML response helpers (KooKoo markup)
// ---------------------------------------------------------------------------

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function sayThenListen(text: string): string {
  return `<response><playtext lang="${LANG}">${escapeXml(text)}</playtext><recognize type="ggl" lang="${LANG}" timeout="8" silence="3"/></response>`
}

function sayThenHangup(text: string): string {
  return `<response><playtext lang="${LANG}">${escapeXml(text)}</playtext><hangup/></response>`
}

function transferToHuman(text: string): string {
  if (!HUMAN_FALLBACK_NUMBER) {
    // Fail safe, not fail open: never dial an unconfigured/empty number.
    return sayThenHangup(`${text} Unfortunately no one is available right now, please call back.`)
  }
  return `<response><playtext lang="${LANG}">${escapeXml(text)}</playtext><dial timeout="30" moh="default">${escapeXml(HUMAN_FALLBACK_NUMBER)}</dial></response>`
}

function xmlResponse(xml: string): Response {
  return new Response(xml, { status: 200, headers: { 'Content-Type': 'application/xml' } })
}

// ---------------------------------------------------------------------------
// Human-fallback trigger detection
// ---------------------------------------------------------------------------

// English + a few common Tamil phrasings -- flagged for native-speaker review,
// these are best-effort, not verified against real caller phrasing.
const FALLBACK_TRIGGERS = [
  'human', 'agent', 'representative', 'emergency', 'urgent',
  'மனிதர்', 'ஏஜென்ட்', 'அவசரம்',
]

function requestsHumanFallback(text: string): boolean {
  const lower = text.toLowerCase()
  return FALLBACK_TRIGGERS.some((trigger) => lower.includes(trigger.toLowerCase()))
}

// ---------------------------------------------------------------------------
// LLM helper -- plain fetch to OpenAI's REST API (no new dependency added).
// ---------------------------------------------------------------------------

async function askLLM(systemPrompt: string, userText: string): Promise<string> {
  // Sarvam Chat Completion -- verified request/response shape against
  // docs.sarvam.ai/api-reference/chat/chat-completions: POST .../v1/chat/completions,
  // OpenAI-compatible messages[]/choices[0].message.content shape.
  const res = await fetch('https://api.sarvam.ai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'api-subscription-key': SARVAM_API_KEY },
    body: JSON.stringify({
      model: LLM_MODEL,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userText },
      ],
    }),
  })
  if (!res.ok) throw new Error(`Sarvam request failed: ${res.status}`)
  const body = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>
  }
  return (body.choices?.[0]?.message?.content ?? '').trim()
}

// ---------------------------------------------------------------------------
// Internal relay to the existing check-availability/book-appointment routes
// (same pattern as s2s-tool-call.ts) -- reuses the real Supabase logic
// unmodified, never reimplements booking against a third party.
// ---------------------------------------------------------------------------

async function callInternalApi(route: string, args: Record<string, unknown>): Promise<any> {
  const res = await fetch(`${BASE_URL}${route}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-vapi-secret': WEBHOOK_SECRET },
    body: JSON.stringify(args),
  })
  return res.json()
}

async function sendConfirmationSms(toPhone: string, message: string): Promise<void> {
  if (!OZONETEL_API_KEY) {
    // Not logging `message` -- it embeds doctor name/appointment time, which
    // is service-context PII, even on this warn-and-skip dev path.
    console.warn('OZONETEL_API_KEY not set -- skipping SMS confirmation')
    return
  }
  // NOTE: `message` must be the exact text of a DLT-registered template with
  // only the variable slots filled in -- TRAI blocks unregistered content.
  // See setup docs for the template to register.
  const params = new URLSearchParams({
    phone_no: toPhone,
    api_key: OZONETEL_API_KEY,
    message,
    ...(OZONETEL_SENDER_ID ? { senderid: OZONETEL_SENDER_ID } : {}),
  })
  try {
    // https, verified working -- the api_key and caller phone number in this
    // query string must not transit or get logged in plaintext (see catch below).
    await fetch(`https://in1-cpaas.ozonetel.com/outbound/outbound_sms.php?${params.toString()}`)
  } catch {
    // Not logging the caught exception -- it can carry the request URL,
    // which embeds OZONETEL_API_KEY and the caller's phone number.
    console.error('SMS confirmation send failed (booking still succeeded)')
  }
}

// ---------------------------------------------------------------------------
// Conversation step handlers
// ---------------------------------------------------------------------------

async function handleNewCall(session: CallSession): Promise<Response> {
  session.step = 'GREETING'
  return xmlResponse(
    sayThenListen('Hello, welcome to the clinic. Vera here. Could you tell me your full name, please?'),
  )
}

async function handleGreeting(session: CallSession, text: string): Promise<Response> {
  const name = await askLLM(
    'Extract only the person\'s full name from this transcript. Reply with just the name, or UNCLEAR if none is present.',
    text,
  )
  if (!name || name.toUpperCase() === 'UNCLEAR') {
    session.unrecognizedCount++
    return xmlResponse(sayThenListen("Sorry, I didn't catch your name. Could you say it again?"))
  }
  session.unrecognizedCount = 0
  session.patientName = name
  session.step = 'GOT_NAME'
  return xmlResponse(sayThenListen(`Thanks, ${name}. Is this for a hair or a skin consultation?`))
}

async function handleGotName(session: CallSession, text: string): Promise<Response> {
  const service = await askLLM(
    'Classify this reply as exactly one word: "Hair", "Skin", or UNCLEAR.',
    text,
  )
  if (!service || service.toUpperCase() === 'UNCLEAR') {
    session.unrecognizedCount++
    return xmlResponse(sayThenListen('Sorry, is that for hair or skin?'))
  }
  session.unrecognizedCount = 0
  session.service = service
  session.step = 'GOT_SERVICE'
  return xmlResponse(sayThenListen('What date would you like to come in?'))
}

async function handleGotService(session: CallSession, text: string): Promise<Response> {
  const today = new Date().toISOString().slice(0, 10)
  const isoDate = await askLLM(
    `Today's date is ${today}. Convert the caller's requested date into strict YYYY-MM-DD format. Reply with just the date, or UNCLEAR if you cannot determine one.`,
    text,
  )
  if (!isoDate || isoDate.toUpperCase() === 'UNCLEAR' || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    session.unrecognizedCount++
    return xmlResponse(sayThenListen("Sorry, I didn't get the date. Could you repeat it?"))
  }
  session.unrecognizedCount = 0
  session.date = isoDate

  const result = await callInternalApi('/api/check-availability', { date: isoDate })
  const slots: Array<SlotOption> = result?.available_slots ?? []
  if (!slots.length) {
    session.step = 'GOT_SERVICE' // stay here, let them try another date
    return xmlResponse(sayThenListen('Sorry, there are no open slots that day. Could you try another date?'))
  }

  session.offeredSlots = slots.slice(0, 3)
  session.step = 'GOT_DATE'
  const optionsText = session.offeredSlots
    .map((s, i) => `Option ${i + 1}: ${s.doctor_name} at ${s.display_time}`)
    .join('. ')
  return xmlResponse(sayThenListen(`${optionsText}. Which option would you like?`))
}

async function handleGotDate(session: CallSession, text: string): Promise<Response> {
  const options = session.offeredSlots ?? []
  const optionsList = options.map((s, i) => `${i + 1}: ${s.doctor_name} at ${s.display_time}`).join('; ')
  const choice = await askLLM(
    `The caller was offered these options: ${optionsList}. Reply with just the option number (1, 2, or 3) they picked, or UNCLEAR.`,
    text,
  )
  const idx = parseInt(choice, 10) - 1
  if (Number.isNaN(idx) || idx < 0 || idx >= options.length) {
    session.unrecognizedCount++
    return xmlResponse(sayThenListen('Sorry, which option -- one, two, or three?'))
  }
  session.unrecognizedCount = 0
  session.chosenSlot = options[idx]
  session.step = 'GOT_SLOT_CHOICE'
  const slot = options[idx]
  return xmlResponse(
    sayThenListen(
      `To confirm: booking with ${slot.doctor_name} at ${slot.display_time} for ${session.patientName}. Should I go ahead? Say yes or no.`,
    ),
  )
}

async function handleGotSlotChoice(session: CallSession, text: string): Promise<Response> {
  const confirmed = await askLLM('Reply with exactly YES or NO based on whether the caller confirmed.', text)

  if (confirmed.toUpperCase() !== 'YES') {
    session.unrecognizedCount++
    return xmlResponse(sayThenListen('No problem, should I go ahead and book it? Yes or no?'))
  }

  // Idempotency guard: a webhook retry hitting this step again after a
  // successful booking must not book a second time.
  if (session.bookedAppointmentId) {
    return xmlResponse(sayThenHangup('Your appointment is already confirmed. Thank you, goodbye.'))
  }

  const slot = session.chosenSlot
  if (!slot || !session.patientName) {
    return xmlResponse(transferToHuman('Something went wrong on my end. Let me transfer you to our desk.'))
  }

  const bookResult = await callInternalApi('/api/book-appointment', {
    doctor_id: slot.doctor_id,
    patient_name: session.patientName,
    patient_phone: session.callerPhone,
    scheduled_at: slot.scheduled_at,
    service: session.service,
  })

  if (!bookResult?.success) {
    if (bookResult?.error === 'slot_taken') {
      session.step = 'GOT_SERVICE'
      return xmlResponse(sayThenListen('Sorry, that slot was just taken. Could you tell me the date again?'))
    }
    return xmlResponse(transferToHuman('Sorry, I ran into an issue booking that. Let me transfer you to our desk.'))
  }

  session.bookedAppointmentId = bookResult.appointment_id
  session.step = 'CONFIRMED'

  void sendConfirmationSms(
    session.callerPhone,
    `Your appointment with ${slot.doctor_name} on ${slot.display_time} is confirmed. -- Clinic`,
  )

  return xmlResponse(
    sayThenHangup(`Your appointment with ${slot.doctor_name} at ${slot.display_time} is confirmed. Thank you, goodbye.`),
  )
}

// ---------------------------------------------------------------------------
// Route
// ---------------------------------------------------------------------------

export const Route = createFileRoute('/api/ozonetel-voice')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        sweepStaleSessions()

        const params = new URL(request.url).searchParams

        // KooKoo has no request-signing scheme (unlike Twilio's
        // X-Twilio-Signature) -- this shared token, configured as part of the
        // webhook URL in Ozonetel's dashboard, is the only thing standing
        // between this endpoint and anyone who can guess/observe a `sid` and
        // hijack or spam-create sessions (each of which can trigger a billed
        // OpenAI call). Reject anything that doesn't present it.
        if (OZONETEL_WEBHOOK_TOKEN && !timingSafeStringEqual(params.get('token') ?? '', OZONETEL_WEBHOOK_TOKEN)) {
          return new Response('Unauthorized', { status: 401 })
        }

        const event = params.get('event') ?? ''
        const sid = params.get('sid') ?? ''
        const cid = (params.get('cid') ?? '').trim()
        const calledNumber = params.get('called_number') ?? ''
        const data = (params.get('data') ?? '').trim()

        if (!sid) {
          return xmlResponse(sayThenHangup('Sorry, something went wrong. Goodbye.'))
        }

        console.log('[ozonetel]', { event, sid, caller: maskPhone(cid), calledNumber })

        let session = sessions.get(sid)
        if (event === 'NewCall') {
          if (sessions.size >= MAX_CONCURRENT_SESSIONS) {
            return xmlResponse(sayThenHangup('Sorry, we are at capacity right now. Please call back shortly.'))
          }
          session = {
            sid,
            callerPhone: cid,
            calledNumber, // multi-tenant routing stub -- see file header
            step: 'GREETING',
            unrecognizedCount: 0,
            lastActivity: Date.now(),
          }
          sessions.set(sid, session)
          return handleNewCall(session)
        }
        if (!session) {
          // Unknown/expired sid on a non-NewCall event -- do NOT create a
          // fresh session here. Doing so previously meant any request with a
          // random sid and event=Recognize silently started a real,
          // LLM-billed conversation: a free cost-amplification and
          // memory-growth vector for anyone hitting this endpoint directly.
          return xmlResponse(sayThenHangup('Sorry, this call session has expired. Please call again.'))
        }
        session.lastActivity = Date.now()

        if (event === 'Hangup') {
          sessions.delete(sid)
          return xmlResponse('<response></response>')
        }

        if (event !== 'Recognize') {
          return xmlResponse(sayThenListen('Sorry, could you repeat that?'))
        }

        if (requestsHumanFallback(data)) {
          return xmlResponse(transferToHuman('Sure, let me connect you to our front desk.'))
        }

        try {
          let response: Response
          switch (session.step) {
            case 'GREETING':
              response = await handleGreeting(session, data)
              break
            case 'GOT_NAME':
              response = await handleGotName(session, data)
              break
            case 'GOT_SERVICE':
              response = await handleGotService(session, data)
              break
            case 'GOT_DATE':
              response = await handleGotDate(session, data)
              break
            case 'GOT_SLOT_CHOICE':
              response = await handleGotSlotChoice(session, data)
              break
            case 'CONFIRMED':
              response = xmlResponse(sayThenHangup('Your appointment is already confirmed. Goodbye.'))
              break
            default:
              response = xmlResponse(transferToHuman('Let me connect you to our front desk.'))
          }

          // Checked AFTER dispatch, not before -- the step handlers above are
          // what increment unrecognizedCount on a failed turn, so checking
          // first would only ever catch turns before the current one, taking
          // one extra failure beyond MAX_UNRECOGNIZED_TURNS to actually trigger.
          if (session.unrecognizedCount >= MAX_UNRECOGNIZED_TURNS) {
            return xmlResponse(transferToHuman("I'm having trouble understanding. Let me connect you to our front desk."))
          }
          return response
        } catch (exc) {
          // LLM/our-API failure -- apologize and hand off, never hang up silently.
          console.error('[ozonetel] step failed:', session.step, exc)
          return xmlResponse(
            transferToHuman("Sorry, I'm having a technical issue. Let me connect you to our front desk."),
          )
        }
      },
    },
  },
})
