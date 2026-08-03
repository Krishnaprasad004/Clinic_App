import { DndContext, DragOverlay, PointerSensor, useDraggable, useDroppable, useSensor, useSensors } from '@dnd-kit/core'
import type { DragEndEvent, DragStartEvent } from '@dnd-kit/core'
import { createFileRoute } from '@tanstack/react-router'
import { GripVertical, Phone, Plus, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Avatar, Card } from '#/components/ui/Card'
import { PageHeader } from '#/components/ui/PageHeader'
import { PlatformChip } from '#/components/ui/PlatformChip'
import { leads as INITIAL_LEADS } from '#/data/mock'
import type { Lead, LeadStatus, Platform } from '#/data/types'
import { formatRelative } from '#/lib/format'
import type { FollowUpResult, LeadDetail, MCPLead } from '#/server/lead-mcp'
import { addLead as addLeadFn, fetchLeadDetail, fetchLeads, triggerFollowUp } from '#/server/lead-mcp'

export const Route = createFileRoute('/dashboard/leads')({
  component: LeadsPage,
})

// ---------------------------------------------------------------------------
// Local extended type — Lead + optional score from MCP
// ---------------------------------------------------------------------------

interface RichLead extends Lead {
  score?: string
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const STAGES: Array<{ key: LeadStatus; label: string; color: string }> = [
  { key: 'new',       label: 'New',       color: 'bg-brand-500' },
  { key: 'contacted', label: 'Contacted', color: 'bg-warning-500' },
  { key: 'followup',  label: 'Follow-up', color: 'bg-danger-500' },
  { key: 'converted', label: 'Converted', color: 'bg-success-500' },
]

const NEXT_STATUS: Record<LeadStatus, LeadStatus | null> = {
  new: 'contacted',
  contacted: 'followup',
  followup: 'converted',
  converted: null,
}

const ADVANCE_LABEL: Record<LeadStatus, string> = {
  new: 'Mark contacted',
  contacted: 'Move to follow-up',
  followup: 'Mark converted',
  converted: 'Converted',
}

const VALID_PLATFORMS = new Set<string>(['instagram', 'facebook', 'google', 'whatsapp', 'youtube'])

const PLATFORM_OPTIONS: Platform[] = ['instagram', 'facebook', 'google', 'whatsapp', 'youtube']

// ---------------------------------------------------------------------------
// MCP → Lead mapper
// ---------------------------------------------------------------------------

function mapMCPLead(raw: MCPLead): RichLead {
  const name = raw.name ?? 'Unknown'
  const initials = name.split(' ').map((w) => w[0] ?? '').join('').slice(0, 2).toUpperCase()

  const stageMap: Record<string, LeadStatus> = {
    new: 'new',
    contacted: 'contacted',
    qualified: 'followup',
    won: 'converted',
  }
  const status: LeadStatus = stageMap[raw.stage ?? ''] ?? 'new'

  const source: Platform = VALID_PLATFORMS.has(raw.source) ? (raw.source as Platform) : 'google'

  return {
    id: raw.id,
    name,
    initials,
    source,
    interest: raw.vehicle ?? '',
    status,
    last_contact_at: raw.last_contact_at ?? new Date().toISOString(),
    next_action: raw.next_action ?? '',
    phone: raw.phone ?? '',
    score: (raw as MCPLead & { score?: string }).score,
  }
}

// ---------------------------------------------------------------------------
// Score badge
// ---------------------------------------------------------------------------

const SCORE_STYLE: Record<string, string> = {
  'HOT+': 'bg-danger-50 text-danger-600',
  'HOT':  'bg-warning-50 text-warning-600',
  'WARM': 'bg-brand-50 text-brand-600',
}

function ScoreBadge({ score }: { score?: string }) {
  if (!score || !SCORE_STYLE[score]) return null
  return (
    <span className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${SCORE_STYLE[score]}`}>
      {score}
    </span>
  )
}

// ---------------------------------------------------------------------------
// Loading skeleton
// ---------------------------------------------------------------------------

function KanbanSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
      {STAGES.map((stage) => (
        <div key={stage.key} className="flex flex-col gap-3">
          <div className="flex items-center gap-2 px-1">
            <span className={`h-2 w-2 rounded-full ${stage.color}`} />
            <span className="text-[13px] font-semibold text-ink-700">{stage.label}</span>
          </div>
          <div className="flex flex-col gap-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="animate-pulse rounded-2xl bg-line-100 p-4" style={{ height: 140 }} />
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Add Lead Modal
// ---------------------------------------------------------------------------

interface AddLeadModalProps {
  onClose: () => void
  onCreated: (lead: RichLead) => void
}

function AddLeadModal({ onClose, onCreated }: AddLeadModalProps) {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [source, setSource] = useState<Platform>('instagram')
  const [interest, setInterest] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim() || !phone.trim() || !interest.trim()) {
      setFormError('Please fill in all fields.')
      return
    }
    setSubmitting(true)
    setFormError(null)
    try {
      const created = await addLeadFn({ data: { name: name.trim(), phone: phone.trim(), source, interest: interest.trim() } })
      onCreated(mapMCPLead(created))
      onClose()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to add lead.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
      <div className="w-full max-w-sm rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-line-100 px-5 py-4">
          <h2 className="text-[15px] font-bold text-ink-900">New lead</h2>
          <button type="button" onClick={onClose} className="text-ink-400 hover:text-ink-700">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4 p-5">
          <div className="flex flex-col gap-1.5">
            <label className="text-[12px] font-semibold text-ink-500">Name</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Priya Sharma"
              className="rounded-xl border border-line-200 bg-line-100/40 px-3.5 py-2.5 text-sm text-ink-900 outline-none focus:border-brand-500 focus:bg-white"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-[12px] font-semibold text-ink-500">Phone</label>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98xxx xxxxx"
              className="rounded-xl border border-line-200 bg-line-100/40 px-3.5 py-2.5 text-sm text-ink-900 outline-none focus:border-brand-500 focus:bg-white"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-[12px] font-semibold text-ink-500">Source</label>
            <select
              value={source}
              onChange={(e) => setSource(e.target.value as Platform)}
              className="rounded-xl border border-line-200 bg-line-100/40 px-3.5 py-2.5 text-sm text-ink-900 outline-none focus:border-brand-500 focus:bg-white"
            >
              {PLATFORM_OPTIONS.map((p) => (
                <option key={p} value={p}>{p.charAt(0).toUpperCase() + p.slice(1)}</option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-[12px] font-semibold text-ink-500">Concern / treatment</label>
            <input
              value={interest}
              onChange={(e) => setInterest(e.target.value)}
              placeholder="e.g. PRP hair therapy"
              className="rounded-xl border border-line-200 bg-line-100/40 px-3.5 py-2.5 text-sm text-ink-900 outline-none focus:border-brand-500 focus:bg-white"
            />
          </div>

          {formError && (
            <p className="rounded-xl bg-danger-50 px-3.5 py-2.5 text-[12px] text-danger-600">{formError}</p>
          )}

          <div className="flex gap-3 border-t border-line-100 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl border border-line-200 py-2.5 text-[13px] font-semibold text-ink-700 hover:border-brand-200 hover:text-brand-600"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 rounded-xl bg-brand-500 py-2.5 text-[13px] font-semibold text-white hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? 'Adding…' : 'Add lead'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

function LeadsPage() {
  const [leads, setLeads] = useState<RichLead[]>(INITIAL_LEADS)
  const [loading, setLoading] = useState(true)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [followUpResults, setFollowUpResults] = useState<Record<string, FollowUpResult>>({})
  const [showAddModal, setShowAddModal] = useState(false)
  const [detailLeadId, setDetailLeadId] = useState<string | null>(null)

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
  )

  useEffect(() => {
    fetchLeads({ data: {} })
      .then((mcpLeads) => {
        if (mcpLeads.length > 0) {
          setLeads(mcpLeads.map(mapMCPLead))
        }
        // if empty, INITIAL_LEADS stays (already set as default)
      })
      .catch(() => {
        // keep INITIAL_LEADS
      })
      .finally(() => setLoading(false))
  }, [])

  const activeLead = leads.find((l) => l.id === activeId)

  function advanceLead(id: string) {
    setLeads((prev) =>
      prev.map((lead) => {
        if (lead.id !== id) return lead
        const next = NEXT_STATUS[lead.status]
        if (!next) return lead
        return { ...lead, status: next, last_contact_at: new Date().toISOString() }
      }),
    )
  }

  function logFollowUp(id: string) {
    setLeads((prev) =>
      prev.map((lead) =>
        lead.id === id ? { ...lead, last_contact_at: new Date().toISOString() } : lead,
      ),
    )
    return triggerFollowUp({ data: { lead_id: id } }).then((result) => {
      if (result && !('error' in result)) {
        setFollowUpResults((prev) => ({ ...prev, [id]: result as FollowUpResult }))
      }
    })
  }

  function handleDragStart({ active }: DragStartEvent) {
    setActiveId(active.id as string)
  }

  function handleDragEnd({ active, over }: DragEndEvent) {
    setActiveId(null)
    if (!over) return
    const newStatus = over.id as LeadStatus
    setLeads((prev) =>
      prev.map((lead) =>
        lead.id === active.id && lead.status !== newStatus
          ? { ...lead, status: newStatus, last_contact_at: new Date().toISOString() }
          : lead,
      ),
    )
  }

  function handleLeadCreated(lead: RichLead) {
    setLeads((prev) => [{ ...lead, status: 'new' }, ...prev])
  }

  return (
    <div>
      <PageHeader
        title="Leads"
        description="Drag cards between columns or use the buttons to move leads through the pipeline."
        action={
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="flex items-center gap-1.5 rounded-xl bg-brand-500 px-4 py-2 text-[13px] font-semibold text-white hover:bg-brand-600"
          >
            <Plus size={15} />
            Add lead
          </button>
        }
      />

      {loading ? (
        <KanbanSkeleton />
      ) : (
        <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
            {STAGES.map((stage) => {
              const stageLeads = leads.filter((lead) => lead.status === stage.key)
              return (
                <KanbanColumn
                  key={stage.key}
                  stage={stage}
                  leads={stageLeads}
                  activeId={activeId}
                  followUpResults={followUpResults}
                  onAdvance={advanceLead}
                  onLogFollowUp={logFollowUp}
                  onOpenDetail={setDetailLeadId}
                />
              )
            })}
          </div>

          <DragOverlay dropAnimation={{ duration: 150, easing: 'ease' }}>
            {activeLead ? (
              <div className="rotate-1 opacity-95 shadow-xl">
                <LeadCard lead={activeLead} isDragging onAdvance={() => {}} onLogFollowUp={() => {}} followUpResult={undefined} />
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      )}

      {showAddModal && (
        <AddLeadModal onClose={() => setShowAddModal(false)} onCreated={handleLeadCreated} />
      )}

      {detailLeadId && (
        <LeadDetailModal
          lead={leads.find(l => l.id === detailLeadId)!}
          followUpResult={followUpResults[detailLeadId]}
          onClose={() => setDetailLeadId(null)}
          onLogFollowUp={() => logFollowUp(detailLeadId)}
        />
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// LeadDetailModal
// ---------------------------------------------------------------------------

function LeadDetailModal({
  lead: cardLead,
  followUpResult,
  onClose,
  onLogFollowUp,
}: {
  lead: RichLead
  followUpResult: FollowUpResult | undefined
  onClose: () => void
  onLogFollowUp: () => void
}) {
  const [detail, setDetail] = useState<LeadDetail | null>(null)
  const [requestingFollowUp, setRequestingFollowUp] = useState(false)

  // Load enriched detail from MCP in the background — non-blocking
  useEffect(() => {
    fetchLeadDetail({ data: { lead_id: cardLead.id } })
      .then((raw) => {
        const result = raw as LeadDetail | { error: string }
        if (result && !('error' in result)) setDetail(result)
      })
      .catch(() => { /* enrichment is optional */ })
  }, [cardLead.id])

  // Auto-generate follow-up as soon as modal opens (not gated on detail)
  useEffect(() => {
    if (followUpResult || requestingFollowUp) return
    handleFollowUp()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function handleFollowUp() {
    setRequestingFollowUp(true)
    Promise.resolve(onLogFollowUp()).finally(() => setRequestingFollowUp(false))
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
      <div className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-line-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <Avatar initials={cardLead.initials} size={30} />
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[15px] font-bold text-ink-900">{cardLead.name}</span>
                <ScoreBadge score={cardLead.score} />
              </div>
              <div className="text-[11px] text-ink-400">{cardLead.phone}</div>
            </div>
          </div>
          <button type="button" onClick={onClose} className="text-ink-400 hover:text-ink-700">
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          <div className="flex flex-col gap-4">

            {/* Basic info from card — always available */}
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <div className="text-ink-400">Source</div>
                <div className="font-medium capitalize text-ink-900">{cardLead.source}</div>
              </div>
              <div>
                <div className="text-ink-400">Stage</div>
                <div className="font-medium capitalize text-ink-900">{cardLead.status}</div>
              </div>
              <div>
                <div className="text-ink-400">Treatment interest</div>
                <div className="font-medium text-ink-900">{cardLead.interest || '—'}</div>
              </div>
              <div>
                <div className="text-ink-400">Enquiries</div>
                <div className="font-medium text-ink-900">
                  {detail?.lead?.enquiry_count ?? 1}
                </div>
              </div>
            </div>

            {/* Timeline — shown when MCP detail is available */}
            {detail && (
              <div className="border-t border-line-100 pt-3">
                <h4 className="mb-2 text-xs font-semibold text-ink-700">Timeline</h4>
                {detail.events.length > 0 ? (
                  <ul className="flex flex-col gap-2">
                    {detail.events.map((ev) => (
                      <li key={ev.id} className="text-xs text-ink-700">
                        <span className="font-medium text-ink-900">{ev.type}</span> — {ev.summary}
                        <div className="text-[10px] text-ink-300">{formatRelative(ev.created_at)}</div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-ink-300">No activity logged yet.</p>
                )}
              </div>
            )}

            {/* AI follow-up — always shown */}
            <div className="border-t border-line-100 pt-3">
              <div className="mb-2 flex items-center justify-between">
                <h4 className="text-xs font-semibold text-ink-700">AI follow-up suggestion</h4>
                <button
                  type="button"
                  onClick={handleFollowUp}
                  disabled={requestingFollowUp}
                  className="text-[11px] font-semibold text-brand-500 hover:text-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {followUpResult ? 'Regenerate' : requestingFollowUp ? 'Generating…' : 'Generate'}
                </button>
              </div>

              {requestingFollowUp && !followUpResult && (
                <div className="flex items-center gap-2 rounded-xl border border-line-200 bg-line-50 px-3 py-3 text-xs text-ink-400">
                  <span className="animate-spin">⏳</span> Generating AI suggestion…
                </div>
              )}

              {followUpResult && followUpResult.action_type === 'none' && (
                <div className="rounded-xl border border-line-200 bg-line-100/40 px-3 py-2.5 text-[11px] text-ink-500">
                  No outreach needed right now — {followUpResult.rationale || 'this lead needs no immediate follow-up.'}
                </div>
              )}

              {followUpResult && followUpResult.action_type !== 'none' && (
                <div className="rounded-xl border border-brand-100 bg-brand-50 px-3 py-3 text-[11px]">
                  <div className="mb-1.5 font-bold text-brand-700">
                    {followUpResult.action_type} via {followUpResult.channel}
                  </div>
                  <p className="whitespace-pre-wrap leading-relaxed text-ink-800">{followUpResult.message}</p>
                  {followUpResult.talking_points?.length > 0 && (
                    <ul className="mt-2.5 flex flex-col gap-1 border-t border-brand-100 pt-2">
                      {followUpResult.talking_points.map((pt, i) => (
                        <li key={i} className="flex gap-1.5 text-ink-600">
                          <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-400" />
                          {pt}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {!requestingFollowUp && !followUpResult && (
                <p className="text-xs text-ink-300">Click Generate to get an AI-suggested follow-up message for this lead.</p>
              )}
            </div>

          </div>
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// KanbanColumn
// ---------------------------------------------------------------------------

function KanbanColumn({
  stage,
  leads,
  activeId,
  followUpResults,
  onAdvance,
  onLogFollowUp,
  onOpenDetail,
}: {
  stage: { key: LeadStatus; label: string; color: string }
  leads: RichLead[]
  activeId: string | null
  followUpResults: Record<string, FollowUpResult>
  onAdvance: (id: string) => void
  onLogFollowUp: (id: string) => void
  onOpenDetail: (id: string) => void
}) {
  const { setNodeRef, isOver } = useDroppable({ id: stage.key })

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2 px-1">
        <span className={`h-2 w-2 rounded-full ${stage.color}`} />
        <h2 className="text-[13px] font-semibold text-ink-700">{stage.label}</h2>
        <span className="rounded-full bg-line-100 px-2 py-0.5 text-[11px] font-semibold text-ink-400">
          {leads.length}
        </span>
      </div>

      <div
        ref={setNodeRef}
        className={`flex min-h-[120px] flex-col gap-3 rounded-2xl p-1 transition-colors ${
          isOver ? 'bg-brand-50 ring-2 ring-brand-200 ring-inset' : ''
        }`}
      >
        {leads.map((lead) => (
          <DraggableLeadCard
            key={lead.id}
            lead={lead}
            isDimmed={activeId !== null && activeId !== lead.id}
            followUpResult={followUpResults[lead.id]}
            onAdvance={() => onAdvance(lead.id)}
            onLogFollowUp={() => onLogFollowUp(lead.id)}
            onOpenDetail={() => onOpenDetail(lead.id)}
          />
        ))}
        {leads.length === 0 ? (
          <div className={`rounded-2xl border-2 border-dashed px-4 py-6 text-center text-xs transition-colors ${isOver ? 'border-brand-300 text-brand-400' : 'border-line-200 text-ink-300'}`}>
            Drop here
          </div>
        ) : null}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// DraggableLeadCard
// ---------------------------------------------------------------------------

function DraggableLeadCard({
  lead,
  isDimmed,
  followUpResult,
  onAdvance,
  onLogFollowUp,
  onOpenDetail,
}: {
  lead: RichLead
  isDimmed: boolean
  followUpResult: FollowUpResult | undefined
  onAdvance: () => void
  onLogFollowUp: () => void
  onOpenDetail: () => void
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: lead.id })

  return (
    <div
      ref={setNodeRef}
      className={`transition-opacity ${isDragging ? 'opacity-0' : isDimmed ? 'opacity-40' : 'opacity-100'}`}
    >
      <LeadCard
        lead={lead}
        dragHandleProps={{ ...attributes, ...listeners }}
        followUpResult={followUpResult}
        onAdvance={onAdvance}
        onLogFollowUp={onLogFollowUp}
        onOpenDetail={onOpenDetail}
      />
    </div>
  )
}

// ---------------------------------------------------------------------------
// LeadCard
// ---------------------------------------------------------------------------

function LeadCard({
  lead,
  dragHandleProps,
  isDragging: _isDragging,
  followUpResult,
  onAdvance,
  onLogFollowUp,
  onOpenDetail,
}: {
  lead: RichLead
  dragHandleProps?: React.HTMLAttributes<HTMLButtonElement>
  isDragging?: boolean
  followUpResult: FollowUpResult | undefined
  onAdvance: () => void
  onLogFollowUp: () => void
  onOpenDetail?: () => void
}) {
  return (
    <div
      role={onOpenDetail ? 'button' : undefined}
      tabIndex={onOpenDetail ? 0 : undefined}
      onClick={onOpenDetail}
      onKeyDown={onOpenDetail ? (e) => { if (e.key === 'Enter') onOpenDetail() } : undefined}
      className={onOpenDetail ? 'cursor-pointer' : undefined}
    >
    <Card padded className="flex flex-col gap-3">
      <div className="flex items-start gap-2">
        {dragHandleProps !== undefined ? (
          <button
            type="button"
            {...dragHandleProps}
            onClick={(e) => e.stopPropagation()}
            className="mt-0.5 cursor-grab touch-none text-ink-300 hover:text-ink-500 active:cursor-grabbing"
            aria-label="Drag to move"
          >
            <GripVertical size={15} />
          </button>
        ) : (
          <div className="mt-0.5 w-[15px]" />
        )}
        <Avatar initials={lead.initials} size={34} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <div className="truncate text-[13.5px] font-semibold text-ink-900">{lead.name}</div>
            <ScoreBadge score={lead.score} />
          </div>
          <div className="text-xs text-ink-400">{lead.phone}</div>
        </div>
      </div>

      <PlatformChip platform={lead.source} />
      <div className="text-xs text-ink-700">{lead.interest}</div>
      <div className="text-[11px] text-ink-300">last contact {formatRelative(lead.last_contact_at)}</div>
      {lead.next_action ? (
        <div className="text-xs font-medium text-ink-700">{lead.next_action}</div>
      ) : null}

      <div className="flex items-center gap-2 border-t border-line-100 pt-3">
        {lead.status !== 'converted' ? (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onAdvance() }}
            className="flex-1 rounded-lg bg-brand-500 px-2.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-600"
          >
            {ADVANCE_LABEL[lead.status]}
          </button>
        ) : (
          <span className="flex-1 rounded-lg bg-success-50 px-2.5 py-2 text-center text-xs font-semibold text-success-500">
            Converted ✓
          </span>
        )}
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onLogFollowUp() }}
          title="Log a follow-up"
          aria-label="Log a follow-up"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line-200 text-ink-500 transition-colors hover:border-brand-200 hover:text-brand-600"
        >
          <Phone size={14} />
        </button>
      </div>

      {followUpResult && (
        <div className="rounded-xl border border-brand-100 bg-brand-50 px-3 py-2.5 text-[11px]">
          <div className="font-semibold text-brand-700">
            AI suggested: {followUpResult.action_type} via {followUpResult.channel}
          </div>
          <details className="mt-1">
            <summary className="cursor-pointer text-brand-500 hover:text-brand-700">View message</summary>
            <p className="mt-1.5 whitespace-pre-wrap text-ink-700">{followUpResult.message}</p>
            {followUpResult.talking_points?.length > 0 && (
              <ul className="mt-2 flex flex-col gap-0.5">
                {followUpResult.talking_points.map((pt, i) => (
                  <li key={i} className="flex gap-1.5 text-ink-600">
                    <span className="mt-1 h-1 w-1 shrink-0 rounded-full bg-brand-400" />
                    {pt}
                  </li>
                ))}
              </ul>
            )}
          </details>
        </div>
      )}
    </Card>
    </div>
  )
}
