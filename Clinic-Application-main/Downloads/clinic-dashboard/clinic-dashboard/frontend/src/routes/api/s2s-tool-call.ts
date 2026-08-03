import { createFileRoute } from '@tanstack/react-router'

const BASE_URL = process.env['VITE_APP_URL'] ?? 'http://localhost:3000'
const WEBHOOK_SECRET = process.env['VAPI_WEBHOOK_SECRET'] ?? ''

const TOOL_ROUTES: Record<string, string> = {
  check_availability: '/api/check-availability',
  book_appointment: '/api/book-appointment',
}

interface ToolCallBody {
  name?: string
  arguments?: Record<string, unknown>
}

/**
 * Relay for the browser speech-to-speech client's tool calls. Same-origin
 * only, no secret required from the browser — internally forwards to the
 * existing (unmodified) check-availability/book-appointment routes,
 * attaching the real x-vapi-secret itself so it never reaches the browser bundle.
 */
export const Route = createFileRoute('/api/s2s-tool-call')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const body = ((await request.json().catch(() => ({}))) ?? {}) as ToolCallBody
        const route = body.name ? TOOL_ROUTES[body.name] : undefined

        if (!route) {
          return Response.json(
            { result: { error: 'unknown_tool', message: `No such tool: ${body.name ?? '(missing)'}` } },
            { status: 400 },
          )
        }

        const res = await fetch(`${BASE_URL}${route}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-vapi-secret': WEBHOOK_SECRET },
          body: JSON.stringify(body.arguments ?? {}),
        })

        const result = await res.json()
        return Response.json({ result })
      },
    },
  },
})
