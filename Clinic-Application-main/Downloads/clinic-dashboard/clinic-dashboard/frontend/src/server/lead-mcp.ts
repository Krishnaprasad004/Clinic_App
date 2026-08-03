import { createServerFn } from '@tanstack/react-start'
import { callLeadMCP } from '../lib/mcp-clients'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface MCPLead {
  id: string
  name: string
  phone: string
  source: string
  vehicle: string   // maps to "interest" / treatment in clinic context
  stage?: string
  score?: string
  last_contact_at?: string
  next_action?: string
}

export interface FollowUpResult {
  action_type: string
  channel: string
  message: string
  rationale: string
  talking_points: string[]
}

export interface LeadStats {
  total: number
  by_stage?: Record<string, number>
  by_score?: Record<string, number>
  overdue_tasks?: number
}

export interface LeadEvent {
  id: string
  type: string
  summary: string
  created_at: string
}

export interface LeadMessage {
  id: string
  channel: string
  direction: string
  body: string
  created_at: string
}

export interface LeadTask {
  id: string
  title: string
  status: string
  due_at?: string | null
  created_at: string
}

export interface LeadDetail {
  lead: (MCPLead & { score_value?: number; notes?: string | null; budget?: number | null; enquiry_count?: number }) | null
  events: LeadEvent[]
  messages: LeadMessage[]
  tasks: LeadTask[]
}

// ---------------------------------------------------------------------------
// fetchLeads
// ---------------------------------------------------------------------------

export const fetchLeads = createServerFn({ method: 'GET' })
  .validator((raw: unknown) => raw as { stage?: string; score?: string; limit?: number })
  .handler(async ({ data }): Promise<MCPLead[]> => {
    const { stage, score, limit } = data
    try {
      const result = await callLeadMCP('list_leads', {
        ...(stage ? { stage } : {}),
        ...(score ? { score } : {}),
        limit: limit ?? 50,
      })
      // A single-lead result comes back as one object, not a one-element
      // array (see callMCP's content-block normalization) — guard for it.
      if (!result) return []
      return Array.isArray(result) ? (result as MCPLead[]) : [result as MCPLead]
    } catch (err) {
      console.error('[Lead MCP] fetchLeads error:', err)
      return []
    }
  })

// ---------------------------------------------------------------------------
// addLead
// ---------------------------------------------------------------------------

interface IntakeResponse {
  success: boolean
  lead: {
    id: string
    customer_name: string
    stage: string
    score: string
    vehicle_interest: string
    created_at: string
  }
}

export const addLead = createServerFn({ method: 'POST' })
  .validator((raw: unknown) => raw as {
    name: string
    phone: string
    source: string
    interest: string
    email?: string
    city?: string
    financing?: string
    buy_timeline_days?: number
    purchase_reason?: string
    patient_history?: string
    consultation_requested?: boolean
    contact_medium?: string
    callback_days?: number
  })
  .handler(async ({ data }): Promise<MCPLead> => {
    const {
      name, phone, source, interest, email, city,
      financing, buy_timeline_days, purchase_reason,
      patient_history, consultation_requested, contact_medium, callback_days,
    } = data
    const result = (await callLeadMCP('intake_lead', {
      name,
      phone,
      source,
      vehicle: interest,
      ...(email               ? { email }                                    : {}),
      ...(city                ? { city }                                     : {}),
      ...(financing           ? { financing }                                : {}),
      ...(buy_timeline_days   ? { buy_timeline_days }                        : {}),
      ...(purchase_reason     ? { purchase_reason }                          : {}),
      ...(patient_history     ? { nissan_relationship: patient_history }      : {}),
      ...(consultation_requested !== undefined ? { test_drive: consultation_requested } : {}),
      ...(contact_medium      ? { contact_medium }                           : {}),
      ...(callback_days !== undefined ? { callback_days }                    : {}),
    })) as IntakeResponse

    // intake_lead returns { success, lead: {...}, scoring, assignment } — the
    // nested lead uses customer_name/vehicle_interest, and never echoes phone
    // back, so merge it with what was submitted rather than treating the
    // whole wrapper as a flat MCPLead.
    return {
      id: result.lead.id,
      name: result.lead.customer_name ?? name,
      phone,
      source,
      vehicle: result.lead.vehicle_interest ?? interest,
      stage: result.lead.stage,
      score: result.lead.score,
      last_contact_at: result.lead.created_at,
    }
  })

// ---------------------------------------------------------------------------
// triggerFollowUp
// ---------------------------------------------------------------------------

export const triggerFollowUp = createServerFn({ method: 'POST' })
  .validator((raw: unknown) => raw as { lead_id: string })
  .handler(async ({ data }): Promise<FollowUpResult | { error: string }> => {
    try {
      const result = await callLeadMCP('run_followup', { lead_id: data.lead_id })
      return result as FollowUpResult
    } catch (err) {
      return { error: err instanceof Error ? err.message : String(err) }
    }
  })

// ---------------------------------------------------------------------------
// fetchLeadDetail
// ---------------------------------------------------------------------------

export const fetchLeadDetail = createServerFn({ method: 'GET' })
  .validator((raw: unknown) => raw as { lead_id: string })
  .handler(async ({ data }): Promise<LeadDetail | { error: string }> => {
    try {
      const result = await callLeadMCP('get_lead', { lead_id: data.lead_id })
      return result as LeadDetail
    } catch (err) {
      return { error: err instanceof Error ? err.message : String(err) }
    }
  })

// ---------------------------------------------------------------------------
// fetchLeadStats
// ---------------------------------------------------------------------------

export const fetchLeadStats = createServerFn({ method: 'GET' })
  .validator((raw: unknown) => raw as Record<string, never>)
  .handler(async (): Promise<LeadStats | null> => {
    try {
      const result = await callLeadMCP('get_dashboard_stats', {})
      return result as LeadStats
    } catch (err) {
      console.error('[Lead MCP] fetchLeadStats error:', err)
      return null
    }
  })
