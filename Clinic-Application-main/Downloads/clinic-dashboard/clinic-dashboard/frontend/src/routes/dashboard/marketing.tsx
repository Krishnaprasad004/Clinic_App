import { createFileRoute } from '@tanstack/react-router'
import { Check, Loader2, RefreshCw, Sparkles, Upload } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { PageHeader } from '#/components/ui/PageHeader'
import { PLATFORMS_META } from '#/data/types'
import type { Platform } from '#/data/types'
import type { CalendarDay, PostContent } from '#/server/marketing-mcp'
import { checkPostCompliance, generatePostContent, planContentCalendar } from '#/server/marketing-mcp'

export const Route = createFileRoute('/dashboard/marketing')({
  component: MarketingPage,
})

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const ALL_PLATFORMS = Object.keys(PLATFORMS_META) as Platform[]

const PLATFORM_EXT: Record<Platform, { connected: boolean }> = {
  instagram: { connected: true  },
  facebook:  { connected: true  },
  google:    { connected: true  },
  whatsapp:  { connected: true  },
  youtube:   { connected: false },
}

const TREATMENTS = ['PRP hair regrowth', 'Hair transplant', 'Acne peel', 'Laser hair reduction', 'Dandruff treatment']
const OBJECTIVES = ['Bookings', 'Awareness', 'Festive offer', 'Patient retention']
const TONES      = ['Friendly', 'Clinical', 'Festive', 'Reassuring']
const WIZARD_STEPS = ['Brief', 'AI Draft', 'Campaign & Schedule', 'Review & Publish']

// ---------------------------------------------------------------------------
// Marketing wizard
// ---------------------------------------------------------------------------

function MarketingWizard() {
  const [step, setStep] = useState(0)
  const [published, setPublished] = useState<'scheduled' | 'draft' | null>(null)
  const [publishing, setPublishing] = useState(false)

  // Step 1
  const [treatment, setTreatment] = useState('PRP hair regrowth')
  const [objective, setObjective] = useState('Bookings')
  const [theme, setTheme] = useState('')
  const [tone, setTone] = useState('Friendly')
  const [selPlatforms, setSelPlatforms] = useState<Platform[]>(
    ALL_PLATFORMS.filter(p => PLATFORM_EXT[p].connected)
  )

  // Step 2
  const [generating, setGenerating] = useState(false)
  const [genError, setGenError] = useState<string | null>(null)
  const [aiContent, setAiContent] = useState<PostContent | null>(null)
  const [draftHeadline, setDraftHeadline] = useState('')
  const [draftSubheadline, setDraftSubheadline] = useState('')
  const [draftCaption, setDraftCaption] = useState('')
  const [draftHashtags, setDraftHashtags] = useState('')
  const [draftCta, setDraftCta] = useState('')
  const [compliance, setCompliance] = useState<{ compliance: string; flags: string[] } | null>(null)
  const [posterPreview, setPosterPreview] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  // Step 3
  const [scheduleMode, setScheduleMode] = useState<'single' | 'campaign'>('campaign')
  const [postDate, setPostDate] = useState(new Date().toISOString().split('T')[0] ?? '')
  const [postTime, setPostTime] = useState('18:00')
  const [campaignName, setCampaignName] = useState('')
  const [campaignGoal, setCampaignGoal] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [calDays, setCalDays] = useState<CalendarDay[] | null>(null)
  const [planning, setPlanning] = useState(false)

  function togglePlatform(p: Platform) {
    setSelPlatforms(prev => prev.includes(p) ? prev.filter(x => x !== p) : [...prev, p])
  }

  const handleGenerate = useCallback(async () => {
    setGenerating(true)
    setAiContent(null)
    setCompliance(null)
    setGenError(null)
    try {
      const result = await generatePostContent({
        data: { treatment, channel: selPlatforms[0] ?? 'instagram', theme: theme || `Promote ${treatment}` },
      })
      if (result) {
        setAiContent(result)
        setDraftHeadline(result.headline ?? '')
        setDraftSubheadline(result.subheadline ?? '')
        setDraftCaption(result.caption ?? '')
        setDraftHashtags((result.hashtags ?? []).join(' '))
        setDraftCta(result.cta ?? '')
        const comp = await checkPostCompliance({
          data: { caption: result.caption, hashtags: result.hashtags ?? [], channel: selPlatforms[0] ?? 'instagram' },
        })
        setCompliance(comp)
      }
    } catch (err) {
      setGenError('Could not reach the AI service. Make sure the marketing MCP service is running, then retry.')
      console.error('[AI Draft] error:', err)
    } finally {
      setGenerating(false)
    }
  }, [treatment, selPlatforms, theme])

  // Auto-generate when user enters Step 2
  useEffect(() => {
    if (step === 1) void handleGenerate()
  }, [step, handleGenerate])

  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setPosterPreview(URL.createObjectURL(file))
  }


  async function handlePlanCalendar() {
    if (!campaignName || !campaignGoal || !startDate || !endDate) return
    setPlanning(true); setCalDays(null)
    try {
      const result = await planContentCalendar({
        data: { campaign_name: campaignName, goal: campaignGoal, start_date: startDate, end_date: endDate, treatments: [treatment] },
      })
      if (result) setCalDays(result.days)
    } catch (err) {
      console.error('[Campaign] error:', err)
    } finally {
      setPlanning(false)
    }
  }

  async function handlePublish(mode: 'scheduled' | 'draft') {
    setPublishing(true)
    // Simulate a brief save delay for UX feedback
    await new Promise(r => setTimeout(r, 800))
    setPublishing(false)
    setPublished(mode)
  }

  function handleReset() {
    setStep(0)
    setPublished(null)
    setAiContent(null)
    setDraftHeadline(''); setDraftSubheadline(''); setDraftCaption(''); setDraftHashtags(''); setDraftCta('')
    setCompliance(null)
    setPosterPreview(null)
    setCampaignName(''); setCampaignGoal(''); setStartDate(''); setEndDate(''); setCalDays(null)
    setTheme(''); setTone('Friendly')
  }

  // ── Step renders ──────────────────────────────────────────────────────────

  function renderStep() {
    // Step 1: Brief
    if (step === 0) return (
      <div className="flex flex-col gap-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label className="text-[12px] font-bold text-ink-500">Treatment / service</label>
            <select value={treatment} onChange={e => setTreatment(e.target.value)}
              className="rounded-xl border border-line-200 bg-line-100/40 px-3.5 py-2.5 text-[13px] text-ink-900 outline-none focus:border-brand-500 focus:bg-white">
              {TREATMENTS.map(t => <option key={t}>{t}</option>)}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-[12px] font-bold text-ink-500">Objective</label>
            <select value={objective} onChange={e => setObjective(e.target.value)}
              className="rounded-xl border border-line-200 bg-line-100/40 px-3.5 py-2.5 text-[13px] text-ink-900 outline-none focus:border-brand-500 focus:bg-white">
              {OBJECTIVES.map(o => <option key={o}>{o}</option>)}
            </select>
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-[12px] font-bold text-ink-500">Theme / goal</label>
          <input value={theme} onChange={e => setTheme(e.target.value)}
            placeholder={`e.g. promote ${treatment} this monsoon`}
            className="rounded-xl border border-line-200 bg-line-100/40 px-3.5 py-2.5 text-[13px] text-ink-900 outline-none focus:border-brand-500 focus:bg-white" />
        </div>
        <div className="flex flex-col gap-2">
          <label className="text-[12px] font-bold text-ink-500">Tone</label>
          <div className="flex flex-wrap gap-2">
            {TONES.map(t => (
              <button key={t} type="button" onClick={() => setTone(t)}
                className={`rounded-full border px-3.5 py-1.5 text-[12.5px] font-bold transition-colors ${tone === t ? 'border-brand-500 bg-brand-50 text-brand-600' : 'border-line-200 text-ink-500 hover:border-brand-200'}`}>
                {t}
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <label className="text-[12px] font-bold text-ink-500">Publish to</label>
          <div className="flex flex-wrap gap-2">
            {ALL_PLATFORMS.map(p => {
              const meta = PLATFORMS_META[p]
              const ext  = PLATFORM_EXT[p]
              const on   = selPlatforms.includes(p)
              return (
                <button key={p} type="button" onClick={() => ext.connected && togglePlatform(p)}
                  style={{ opacity: ext.connected ? 1 : 0.4 }}
                  className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-[12.5px] font-bold transition-colors ${on ? 'border-brand-500 bg-brand-50 text-brand-600' : 'border-line-200 text-ink-500'}`}>
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: meta.color }} />
                  {meta.label}
                </button>
              )
            })}
          </div>
        </div>
      </div>
    )

    // Step 2: AI Draft
    if (step === 1) return (
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Left: AI draft */}
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-bold text-ink-900">AI-generated draft</span>
            <button type="button" onClick={() => void handleGenerate()} disabled={generating}
              className="flex items-center gap-1.5 rounded-xl border border-line-200 px-3 py-1.5 text-[12px] font-bold text-ink-500 hover:border-brand-200 hover:text-brand-600 disabled:opacity-40">
              {generating ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
              {aiContent ? 'Regenerate' : 'Generate'}
            </button>
          </div>

          {generating && (
            <div className="flex items-center justify-center gap-2 rounded-2xl border border-line-200 py-10 text-ink-400">
              <Loader2 size={18} className="animate-spin text-brand-500" />
              <span className="text-[12.5px]">Generating your draft…</span>
            </div>
          )}
          {!generating && !aiContent && genError && (
            <div className="flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-danger-200 bg-danger-50 py-10 text-center">
              <p className="max-w-xs text-[12.5px] text-danger-600">{genError}</p>
              <button type="button" onClick={() => void handleGenerate()}
                className="flex items-center gap-1.5 rounded-xl bg-brand-500 px-4 py-2 text-[12.5px] font-bold text-white hover:bg-brand-600">
                <RefreshCw size={13} /> Retry
              </button>
            </div>
          )}
          {!generating && !aiContent && !genError && (
            <div className="flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-line-200 py-10 text-center">
              <Sparkles size={22} className="text-brand-300" />
              <p className="text-[12.5px] text-ink-400">Preparing your draft…</p>
            </div>
          )}
          {aiContent && (
            <div className="flex flex-col gap-3 rounded-2xl border border-brand-200 bg-brand-50 p-4">
              <div className="flex flex-col gap-1">
                <label className="text-[10.5px] font-bold uppercase tracking-wide text-brand-400">Headline</label>
                <input
                  value={draftHeadline}
                  onChange={e => setDraftHeadline(e.target.value)}
                  className="rounded-lg border border-brand-200 bg-white px-3 py-2 text-[14px] font-extrabold text-brand-700 outline-none focus:border-brand-500"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-[10.5px] font-bold uppercase tracking-wide text-brand-400">Subheadline</label>
                <input
                  value={draftSubheadline}
                  onChange={e => setDraftSubheadline(e.target.value)}
                  className="rounded-lg border border-brand-200 bg-white px-3 py-2 text-[12px] text-brand-500 outline-none focus:border-brand-500"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-[10.5px] font-bold uppercase tracking-wide text-brand-400">Caption</label>
                <textarea
                  value={draftCaption}
                  onChange={e => setDraftCaption(e.target.value)}
                  rows={4}
                  className="resize-none rounded-lg border border-brand-200 bg-white px-3 py-2 text-[12.5px] leading-relaxed text-ink-900 outline-none focus:border-brand-500"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-[10.5px] font-bold uppercase tracking-wide text-brand-400">Hashtags</label>
                <input
                  value={draftHashtags}
                  onChange={e => setDraftHashtags(e.target.value)}
                  className="rounded-lg border border-brand-200 bg-white px-3 py-2 text-[11.5px] text-ink-400 outline-none focus:border-brand-500"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-[10.5px] font-bold uppercase tracking-wide text-brand-400">CTA</label>
                <input
                  value={draftCta}
                  onChange={e => setDraftCta(e.target.value)}
                  className="rounded-lg border border-brand-200 bg-white px-3 py-2 text-[11.5px] font-bold text-brand-600 outline-none focus:border-brand-500"
                />
              </div>
            </div>
          )}

          {compliance && (
            <div className={`flex items-center gap-2 rounded-xl px-3 py-2 text-[12px] font-bold ${compliance.compliance === 'approved' ? 'bg-success-50 text-success-500' : compliance.compliance === 'flagged' ? 'bg-warning-50 text-warning-600' : 'bg-line-100 text-ink-400'}`}>
              {compliance.compliance === 'approved' && <Check size={13} />}
              {compliance.compliance === 'approved' ? '✓ Compliance approved' : compliance.compliance === 'flagged' ? `⚠ Flagged: ${compliance.flags.join(', ')}` : 'Compliance unchecked'}
            </div>
          )}
        </div>

        {/* Right: Poster upload */}
        <div className="flex flex-col gap-3">
          <span className="text-[12px] font-bold text-ink-500">Poster image</span>

          {posterPreview ? (
            <>
              <img src={posterPreview} alt="Poster" className="w-full rounded-2xl border border-line-200 object-cover" style={{ aspectRatio: '4/3' }} />
              <button type="button" onClick={() => setPosterPreview(null)}
                className="w-full rounded-xl border border-line-200 py-2 text-[12px] font-bold text-ink-500 hover:border-danger-200 hover:text-danger-500">
                Remove image
              </button>
            </>
          ) : (
            <button type="button" onClick={() => fileRef.current?.click()}
              className="flex w-full flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-line-200 bg-line-50 py-12 hover:border-brand-300 hover:bg-brand-50">
              <Upload size={22} className="text-ink-300" />
              <span className="text-[13px] font-bold text-ink-500">Click to upload poster</span>
              <span className="text-[10.5px] text-ink-300">PNG, JPG, WebP · max 5 MB</span>
            </button>
          )}
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleFileUpload} />
        </div>
      </div>
    )

    // Step 3: Campaign & Schedule
    if (step === 2) return (
      <div className="flex flex-col gap-5">
        <div className="flex gap-1 self-start rounded-xl border border-line-200 bg-line-100/40 p-0.5">
          {(['single', 'campaign'] as const).map(m => (
            <button key={m} type="button" onClick={() => setScheduleMode(m)}
              className={`rounded-[10px] px-4 py-2 text-[12.5px] font-bold capitalize transition-colors ${scheduleMode === m ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-500'}`}>
              {m === 'single' ? 'Single post' : 'Full campaign'}
            </button>
          ))}
        </div>

        {scheduleMode === 'single' ? (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-[12px] font-bold text-ink-500">Date</label>
                <input type="date" value={postDate} onChange={e => setPostDate(e.target.value)}
                  className="rounded-xl border border-line-200 bg-line-100/40 px-3.5 py-2.5 text-[13px] text-ink-900 outline-none focus:border-brand-500" />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-[12px] font-bold text-ink-500">Time</label>
                <input type="time" value={postTime} onChange={e => setPostTime(e.target.value)}
                  className="rounded-xl border border-line-200 bg-line-100/40 px-3.5 py-2.5 text-[13px] text-ink-900 outline-none focus:border-brand-500" />
              </div>
            </div>
            <div className="flex w-fit items-center gap-2 rounded-full bg-brand-50 px-3 py-2 text-[11.5px] font-bold text-brand-600">
              💡 Best time for Instagram: 6:00–7:00 PM
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label className="text-[12px] font-bold text-ink-500">Campaign name</label>
                <input value={campaignName} onChange={e => setCampaignName(e.target.value)}
                  placeholder="e.g. Monsoon Hair Care Drive"
                  className="rounded-xl border border-line-200 bg-line-100/40 px-3.5 py-2.5 text-[13px] text-ink-900 outline-none focus:border-brand-500 focus:bg-white" />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-[12px] font-bold text-ink-500">Goal</label>
                <input value={campaignGoal} onChange={e => setCampaignGoal(e.target.value)}
                  placeholder="e.g. promote PRP results this month"
                  className="rounded-xl border border-line-200 bg-line-100/40 px-3.5 py-2.5 text-[13px] text-ink-900 outline-none focus:border-brand-500 focus:bg-white" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-[12px] font-bold text-ink-500">Start date</label>
                <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)}
                  className="rounded-xl border border-line-200 bg-line-100/40 px-3.5 py-2.5 text-[13px] text-ink-900 outline-none focus:border-brand-500" />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-[12px] font-bold text-ink-500">End date</label>
                <input type="date" value={endDate} onChange={e => setEndDate(e.target.value)}
                  className="rounded-xl border border-line-200 bg-line-100/40 px-3.5 py-2.5 text-[13px] text-ink-900 outline-none focus:border-brand-500" />
              </div>
            </div>
            <button type="button" onClick={() => void handlePlanCalendar()}
              disabled={planning || !campaignName || !campaignGoal || !startDate || !endDate}
              className="flex items-center justify-center gap-2 self-start rounded-xl bg-brand-500 px-5 py-2.5 text-[13px] font-bold text-white hover:bg-brand-600 disabled:opacity-40">
              {planning ? <><Loader2 size={14} className="animate-spin" /> Planning…</> : '📅 Generate content calendar'}
            </button>
            {calDays && calDays.length > 0 && (
              <div className="overflow-hidden rounded-xl border border-line-100">
                <table className="w-full text-[12px]">
                  <thead>
                    <tr className="border-b border-line-100 bg-line-50">
                      {['Date', 'Theme', 'Treatment'].map(h => (
                        <th key={h} className="px-3 py-2.5 text-left text-[11px] font-bold uppercase tracking-wide text-ink-300">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {calDays.map(day => (
                      <tr key={day.day_num} className="border-b border-line-100 last:border-0">
                        <td className="px-3 py-2.5 text-ink-400">{day.date}</td>
                        <td className="px-3 py-2.5 text-ink-700">{day.theme}</td>
                        <td className="px-3 py-2.5 text-ink-700">{day.treatment}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    )

    // Step 4: Review & Publish
    return (
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="flex gap-4 rounded-2xl border border-line-200 p-4">
          <div className="flex h-[150px] w-[130px] shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-100 to-brand-50 text-center text-[11px] font-bold text-brand-500">
            Instagram<br />preview
          </div>
          <div className="text-[12.5px] leading-relaxed">
            <div className="font-bold text-ink-900">{draftHeadline || `Promote ${treatment}`}</div>
            <div className="mt-1.5 text-ink-700">{draftCaption || 'Your generated caption will appear here.'}</div>
            <div className="mt-2 text-ink-300">{draftHashtags ? draftHashtags.split(' ').slice(0, 3).join(' ') : '#YourHashtags'} +more</div>
          </div>
        </div>
        <div className="flex flex-col gap-3">
          <div className="text-[13px] font-bold text-ink-900">Schedule summary</div>
          <div className="flex flex-col gap-2 text-[12.5px] text-ink-500">
            <div>📅 &nbsp;{scheduleMode === 'campaign' && calDays ? `${startDate} – ${endDate} · ${calDays.length} posts` : `${postDate} · ${postTime}`}</div>
            <div>📣 &nbsp;{selPlatforms.map(p => PLATFORMS_META[p].label).join(', ')}</div>
            <div>🎯 &nbsp;Objective: {objective}</div>
            <div>💊 &nbsp;Treatment: {treatment}</div>
          </div>
          <div className="mt-3 flex gap-3">
            <button type="button" onClick={() => void handlePublish('scheduled')} disabled={publishing}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-brand-500 py-2.5 text-[13px] font-bold text-white hover:bg-brand-600 disabled:opacity-50">
              {publishing ? <Loader2 size={14} className="animate-spin" /> : null}
              Schedule
            </button>
            <button type="button" onClick={() => void handlePublish('draft')} disabled={publishing}
              className="flex-1 rounded-xl border border-line-200 py-2.5 text-[13px] font-bold text-ink-700 hover:border-brand-200 hover:text-brand-600 disabled:opacity-50">
              Save as draft
            </button>
          </div>
        </div>
      </div>
    )
  }

  // ── Success screen ────────────────────────────────────────────────────────
  if (published) return (
    <div className="flex flex-col items-center gap-6 rounded-2xl border border-line-200 bg-white px-8 py-16 shadow-sm text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-success-50 text-3xl">
        {published === 'scheduled' ? '🎉' : '📝'}
      </div>
      <div>
        <div className="text-[20px] font-extrabold text-ink-900">
          {published === 'scheduled' ? 'Post scheduled!' : 'Saved as draft'}
        </div>
        <div className="mt-1.5 text-[13px] text-ink-400">
          {published === 'scheduled'
            ? `Your ${treatment} post has been scheduled for ${scheduleMode === 'campaign' && calDays ? `${startDate} – ${endDate} (${calDays.length} posts)` : `${postDate} at ${postTime}`} on ${selPlatforms.map(p => PLATFORMS_META[p].label).join(', ')}.`
            : `Your draft for "${draftHeadline || treatment}" has been saved. You can come back and publish it anytime.`}
        </div>
      </div>
      {published === 'scheduled' && (
        <div className="flex flex-wrap justify-center gap-2">
          {selPlatforms.map(p => (
            <span key={p} className="flex items-center gap-1.5 rounded-full border border-line-200 px-3 py-1.5 text-[12px] font-bold text-ink-600">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: PLATFORMS_META[p].color }} />
              {PLATFORMS_META[p].label}
            </span>
          ))}
        </div>
      )}
      <div className="flex gap-3">
        <button type="button" onClick={handleReset}
          className="rounded-xl bg-brand-500 px-6 py-2.5 text-[13px] font-bold text-white hover:bg-brand-600">
          Create another post
        </button>
        <button type="button" onClick={() => setPublished(null)}
          className="rounded-xl border border-line-200 px-6 py-2.5 text-[13px] font-bold text-ink-700 hover:border-brand-200 hover:text-brand-600">
          Back to review
        </button>
      </div>
    </div>
  )

  return (
    <div className="flex flex-col gap-5">
      {/* Stepper */}
      <div className="flex items-center rounded-2xl border border-line-200 bg-white px-6 py-4 shadow-sm">
        {WIZARD_STEPS.map((label, i) => (
          <div key={label} className="flex flex-1 items-center gap-2">
            <div className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 text-[12px] font-bold transition-colors ${i < step ? 'border-success-500 bg-success-500 text-white' : i === step ? 'border-brand-500 bg-brand-500 text-white' : 'border-line-200 text-ink-300'}`}>
              {i < step ? '✓' : i + 1}
            </div>
            <span className={`text-[12.5px] font-bold ${i === step ? 'text-ink-900' : i < step ? 'text-ink-500' : 'text-ink-300'}`}>{label}</span>
            {i < WIZARD_STEPS.length - 1 && (
              <div className={`ml-2 h-0.5 flex-1 rounded-full ${i < step ? 'bg-success-500' : 'bg-line-200'}`} />
            )}
          </div>
        ))}
      </div>

      {/* Wizard body */}
      <div className="overflow-hidden rounded-2xl border border-line-200 bg-white shadow-sm">
        <div className="min-h-[360px] p-7">{renderStep()}</div>
        <div className="flex items-center justify-between border-t border-line-100 bg-line-50/50 px-7 py-4">
          <button type="button" onClick={() => setStep(s => Math.max(0, s - 1))} disabled={step === 0}
            className="rounded-xl border border-line-200 px-5 py-2.5 text-[13px] font-bold text-ink-700 hover:border-brand-200 hover:text-brand-600 disabled:opacity-30">
            Back
          </button>
          <span className="text-[11.5px] font-bold text-ink-300">Step {step + 1} of {WIZARD_STEPS.length}</span>
          <button type="button"
            onClick={() => step < WIZARD_STEPS.length - 1 ? setStep(s => s + 1) : void handlePublish('scheduled')}
            disabled={publishing}
            className="flex items-center gap-2 rounded-xl bg-brand-500 px-5 py-2.5 text-[13px] font-bold text-white hover:bg-brand-600 disabled:opacity-50">
            {publishing && step === WIZARD_STEPS.length - 1 ? <Loader2 size={14} className="animate-spin" /> : null}
            {step === WIZARD_STEPS.length - 1 ? 'Publish' : 'Next'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

function MarketingPage() {
  return (
    <div>
      <PageHeader
        title="Marketing"
        description="Brief it, let AI draft it, plan the campaign, and publish — one flow, start to finish."
      />
      <MarketingWizard />
    </div>
  )
}
