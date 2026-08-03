/**
 * Vapi assistant configuration.
 *
 * HOW TO USE:
 * 1. Go to https://dashboard.vapi.ai → Assistants → Create assistant
 * 2. Use the values from buildAssistantPayload() as the assistant JSON
 *    OR call createVapiAssistant() from a one-off script to create it via API.
 * 3. Copy the returned assistant ID → VAPI_ASSISTANT_ID in .env.local
 * 4. Buy a phone number in Vapi dashboard → assign the assistant to it
 *    (Settings → Phone Numbers → Assign assistant)
 *
 * SARVAM AI VOICE (optional — better Indian English / Tamil):
 * In the Vapi dashboard assistant editor, set Voice → Custom, enter:
 *   Server URL: https://your-domain.com/api/sarvam-voice
 *   The /api/sarvam-voice endpoint proxies Vapi TTS requests to Sarvam AI.
 *   Requires: SARVAM_API_KEY in .env.local
 */

import { VERA_SYSTEM_PROMPT } from '#/data/veraPrompt'

const BASE_URL = process.env['VITE_APP_URL'] ?? 'http://localhost:3000'
const WEBHOOK_SECRET = process.env['VAPI_WEBHOOK_SECRET'] ?? ''

export function buildAssistantPayload() {
  return {
    name: 'Vera — Vignesh Clinic Receptionist',
    model: {
      provider: 'openai',
      model: 'gpt-4o-mini',
      systemPrompt: VERA_SYSTEM_PROMPT,
      tools: [
        {
          type: 'function',
          function: {
            name: 'check_availability',
            description: 'Check available appointment slots for a given date. Call this before booking.',
            parameters: {
              type: 'object',
              properties: {
                date: {
                  type: 'string',
                  description: 'Date in YYYY-MM-DD format. If the caller says "tomorrow", calculate the actual date.',
                },
                doctor_id: {
                  type: 'string',
                  description: 'Optional. UUID of the specific doctor if the caller has a preference.',
                },
              },
              required: ['date'],
            },
          },
          server: {
            url: `${BASE_URL}/api/check-availability`,
            secret: WEBHOOK_SECRET,
          },
        },
        {
          type: 'function',
          function: {
            name: 'book_appointment',
            description: 'Book a confirmed appointment slot for the caller.',
            parameters: {
              type: 'object',
              properties: {
                doctor_id: { type: 'string', description: 'UUID of the doctor from check_availability results.' },
                patient_name: { type: 'string', description: "Caller's full name." },
                patient_phone: { type: 'string', description: "Caller's phone number including country code." },
                scheduled_at: { type: 'string', description: 'ISO 8601 datetime from the available slot.' },
                service: { type: 'string', description: 'What the patient needs, e.g. "Hair loss consultation".' },
              },
              required: ['doctor_id', 'patient_name', 'patient_phone', 'scheduled_at'],
            },
          },
          server: {
            url: `${BASE_URL}/api/book-appointment`,
            secret: WEBHOOK_SECRET,
          },
        },
      ],
    },
    voice: {
      provider: '11labs',
      voiceId: 'Nisha', // ElevenLabs Indian English female voice
      // To use Sarvam AI instead, replace with:
      // provider: 'custom',
      // server: { url: `${BASE_URL}/api/sarvam-voice`, secret: WEBHOOK_SECRET }
    },
    firstMessage: 'Hello! Thank you for calling Vignesh Hair and Skin Clinic. I\'m Vera, your AI assistant. How can I help you today?',
    serverUrl: `${BASE_URL}/api/vapi-webhook`,
    serverUrlSecret: WEBHOOK_SECRET,
    recordingEnabled: true,
    transcriber: {
      provider: 'deepgram',
      model: 'nova-2',
      language: 'en-IN',    // Indian English STT
      keywords: ['Vignesh', 'Priya', 'Arjun', 'Deepa', 'PRP', 'botox', 'derma'],
    },
    analysisPlan: {
      summaryPrompt: 'In 2 sentences: what did the caller want, and what was the outcome (booked/no availability/callback requested)?',
    },
  }
}

export async function createVapiAssistant(): Promise<string> {
  const apiKey = process.env['VAPI_PRIVATE_KEY']
  if (!apiKey) throw new Error('VAPI_PRIVATE_KEY is not set')

  const res = await fetch('https://api.vapi.ai/assistant', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(buildAssistantPayload()),
  })

  if (!res.ok) {
    const text = await res.text()
    throw new Error(`Vapi API error ${res.status}: ${text}`)
  }

  const data = await res.json() as { id: string }
  console.log('✅ Vapi assistant created. ID:', data.id)
  console.log('   → Add to .env.local: VAPI_ASSISTANT_ID=' + data.id)
  return data.id
}
