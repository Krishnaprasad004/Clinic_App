/**
 * Default tool-call executor for the local speech-to-speech realtime client.
 * Relays to the same-origin /api/s2s-tool-call endpoint, which forwards to
 * the existing book-appointment/check-availability handlers server-side
 * (attaching the real webhook secret itself — never exposed to the browser).
 */
export async function defaultExecuteToolCall(
  name: string,
  args: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const res = await fetch('/api/s2s-tool-call', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, arguments: args }),
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`Tool call '${name}' failed: ${res.status} ${text}`)
  }
  const body = (await res.json()) as { result: Record<string, unknown> }
  return body.result
}
