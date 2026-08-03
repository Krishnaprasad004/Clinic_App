const LEAD_MCP_URL = (process.env['LEAD_MCP_URL'] as string | undefined) ?? 'http://localhost:8000'
const MARKETING_MCP_URL = (process.env['MARKETING_MCP_URL'] as string | undefined) ?? 'http://localhost:8002'
const SERVICE_API_KEY = (process.env['SERVICE_API_KEY'] as string | undefined) ?? ''

let _reqId = 0
function nextId() { return ++_reqId }

async function callMCP(baseUrl: string, tool: string, args: Record<string, unknown>): Promise<unknown> {
  const res = await fetch(`${baseUrl}/mcp/`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json, text/event-stream',
      'X-ADIP-Service-Key': SERVICE_API_KEY,
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: nextId(),
      method: 'tools/call',
      params: { name: tool, arguments: args },
    }),
  })

  if (!res.ok) throw new Error(`MCP ${baseUrl} returned HTTP ${res.status}`)

  const contentType = res.headers.get('content-type') ?? ''
  let json: { result?: { content?: Array<{ text?: string }>; isError?: boolean }; error?: { message: string } }
  if (contentType.includes('text/event-stream')) {
    const raw = await res.text()
    const dataLine = raw.split('\n').find((line) => line.startsWith('data:'))
    if (!dataLine) throw new Error('No data in MCP event stream')
    json = JSON.parse(dataLine.slice(5).trim())
  } else {
    json = await res.json()
  }
  if (json.error) throw new Error(json.error.message)

  // Tool-level failures (e.g. lead validation errors) come back as a normal
  // 200 response with isError: true and a plain-English message in the first
  // content block — not JSON, so don't try to JSON.parse it.
  if (json.result?.isError) {
    throw new Error(json.result.content?.[0]?.text ?? `${tool} failed`)
  }

  // FastMCP emits one content block per list item for tools that return a
  // list (e.g. list_leads) — a single dict-returning tool always comes back
  // as exactly one block. Normalize both shapes here.
  const blocks = json.result?.content ?? []
  if (blocks.length === 0) return []
  if (blocks.length === 1) {
    const text = blocks[0].text
    if (!text) throw new Error('Empty MCP response')
    return JSON.parse(text)
  }
  return blocks.map((b) => JSON.parse(b.text ?? 'null'))
}

export function callLeadMCP(tool: string, args: Record<string, unknown>): Promise<unknown> {
  return callMCP(LEAD_MCP_URL, tool, args)
}

export function callMarketingMCP(tool: string, args: Record<string, unknown>): Promise<unknown> {
  return callMCP(MARKETING_MCP_URL, tool, args)
}
