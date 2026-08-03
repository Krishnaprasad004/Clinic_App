/**
 * Optional Sarvam AI TTS proxy — Indian English / Tamil voice for Vapi.
 * In Vapi dashboard: Voice → Custom → Server URL: https://your-domain.com/api/sarvam-voice
 */
import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/sarvam-voice')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (request.headers.get('x-vapi-secret') !== process.env['VAPI_WEBHOOK_SECRET']) {
          return new Response('Unauthorized', { status: 401 })
        }

        const apiKey = process.env['SARVAM_API_KEY']
        if (!apiKey) {
          return Response.json({ error: 'SARVAM_API_KEY not configured' }, { status: 503 })
        }

        const raw = (await request.json().catch(() => ({}))) as { text?: string; message?: { text?: string } } | undefined
        const body = raw ?? {}
        const text = body.text ?? body.message?.text ?? ''
        if (!text) {
          return Response.json({ error: 'no text provided' }, { status: 400 })
        }

        const res = await fetch('https://api.sarvam.ai/text-to-speech', {
          method: 'POST',
          headers: { 'api-subscription-key': apiKey, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            inputs: [text],
            target_language_code: 'en-IN',
            speaker: 'meera',
            pitch: 0,
            pace: 1.0,
            loudness: 1.5,
            speech_sample_rate: 16000,
            enable_preprocessing: true,
            model: 'bulbul:v1',
          }),
        })

        if (!res.ok) {
          return Response.json({ error: `Sarvam error: ${await res.text()}` }, { status: 502 })
        }

        const data = (await res.json()) as { audios?: Array<string> }
        const base64Audio = data.audios?.[0]
        if (!base64Audio) {
          return Response.json({ error: 'No audio returned from Sarvam' }, { status: 502 })
        }

        const binary = Buffer.from(base64Audio, 'base64')
        return new Response(binary, {
          headers: { 'Content-Type': 'audio/wav', 'Content-Length': String(binary.length) },
        })
      },
    },
  },
})
