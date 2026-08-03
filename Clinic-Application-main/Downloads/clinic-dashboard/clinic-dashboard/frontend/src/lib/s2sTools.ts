import { VERA_SYSTEM_PROMPT } from '#/data/veraPrompt'

export { VERA_SYSTEM_PROMPT }

/**
 * Tool schemas for the local speech-to-speech realtime session.
 *
 * Flat OpenAI-Realtime shape ({type, name, description, parameters}), not
 * Vapi's nested {type, function: {name, ...}} shape. Parameters mirror
 * src/server/vapi-config.ts's tool defs exactly: the LLM gets doctor_id from
 * check_availability's results and passes it straight through to
 * book_appointment — no doctor-name matching.
 */
export const S2S_TOOL_SCHEMAS = [
  {
    type: 'function',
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
  {
    type: 'function',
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
] as const
