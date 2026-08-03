import { createFileRoute } from '@tanstack/react-router'
import { CheckCircle2, Loader2, Lock, Phone } from 'lucide-react'
import { useState } from 'react'
import clsx from 'clsx'
import { addLead } from '#/server/lead-mcp'

export const Route = createFileRoute('/enquiry')({
  component: EnquiryPage,
})

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const TREATMENTS = [
  'PRP Hair Treatment',
  'GFC Hair Treatment',
  'Hair Transplant (FUE)',
  'Mesotherapy',
  'Acne Treatment / Chemical Peel',
  'Laser Hair Reduction',
  'Dandruff Treatment',
  'Skin Brightening / Pigmentation',
  'Hydrafacial',
  'General Consultation',
]

const SOURCES = [
  { value: 'instagram', label: 'Instagram', color: '#d6256b' },
  { value: 'facebook',  label: 'Facebook',  color: '#2563eb' },
  { value: 'website',   label: 'Google',    color: '#ea4335' },
  { value: 'phone',     label: 'WhatsApp',  color: '#16a34a' },
  { value: 'walkin',    label: 'Walk-in',   color: '#6b6f8a' },
  { value: 'referral',  label: 'Referral',  color: '#d68b00' },
]

const TIMELINES = [
  { value: 7,   label: 'As soon as possible' },
  { value: 30,  label: 'This month' },
  { value: 90,  label: 'In 2–3 months' },
  { value: 180, label: 'Just exploring' },
]

const REASONS = [
  { value: 'occasion',    label: 'Upcoming occasion' },
  { value: 'replacement', label: 'Getting worse' },
  { value: 'first_car',   label: 'Doctor recommended' },
  { value: 'researching', label: 'Just curious' },
]

const HISTORY = [
  { value: 'current_owner', label: 'Current patient' },
  { value: 'past_owner',    label: 'Visited before' },
  { value: 'referred',      label: 'Referred by someone' },
  { value: 'new',           label: 'First visit' },
]

const FINANCING = [
  { value: 'cash',         label: 'Paying cash' },
  { value: 'pre_approved', label: 'Have a plan' },
  { value: 'loan_needed',  label: 'Will arrange' },
  { value: 'unsure',       label: 'Not sure yet' },
]

const CONTACT_MEDIUM = [
  { value: 'call',      label: 'Call me' },
  { value: 'whatsapp',  label: 'WhatsApp' },
  { value: 'either',    label: 'Either works' },
]

const CALLBACK = [
  { value: 0, label: 'Today' },
  { value: 1, label: 'Tomorrow' },
  { value: 5, label: 'This week' },
]

// ---------------------------------------------------------------------------
// Shared styles
// ---------------------------------------------------------------------------

const inputClass =
  'w-full rounded-xl border border-line-200 bg-line-100/40 px-3.5 py-2.5 text-sm text-ink-900 outline-none transition focus:border-brand-500 focus:bg-white placeholder:text-ink-300'

const selectClass =
  'w-full rounded-xl border border-line-200 bg-line-100/40 px-3.5 py-2.5 text-sm text-ink-900 outline-none transition focus:border-brand-500 focus:bg-white appearance-none cursor-pointer'

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[10px] font-bold uppercase tracking-widest text-ink-400">{children}</p>
  )
}

function ChipGroup<T extends string | number>({
  label,
  required,
  options,
  value,
  onChange,
}: {
  label: string
  required?: boolean
  options: { value: T; label: string; color?: string }[]
  value: T | null
  onChange: (v: T) => void
}) {
  return (
    <div className="flex flex-col gap-2">
      <label className="text-xs font-semibold text-ink-900">
        {label}{required && <span className="ml-1 text-danger-500">*</span>}
      </label>
      <div className="flex flex-wrap gap-2">
        {options.map(o => (
          <button
            key={String(o.value)}
            type="button"
            onClick={() => onChange(o.value)}
            className={clsx(
              'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition',
              value === o.value
                ? 'border-brand-500 bg-brand-50 text-brand-500'
                : 'border-line-200 bg-white text-ink-500 hover:border-brand-500 hover:text-brand-500',
            )}
          >
            {o.color && <span className="h-1.5 w-1.5 rounded-full" style={{ background: o.color }} />}
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Page component
// ---------------------------------------------------------------------------

function EnquiryPage() {
  // Section 1 — Your details
  const [name,      setName]      = useState('')
  const [phone,     setPhone]     = useState('')
  const [email,     setEmail]     = useState('')
  const [treatment, setTreatment] = useState('')
  const [source,    setSource]    = useState<string | null>(null)
  const [city,      setCity]      = useState('')

  // Section 2 — Help us prepare
  const [timeline,     setTimeline]     = useState<number | null>(null)
  const [reason,       setReason]       = useState<string | null>(null)
  const [history,      setHistory]      = useState<string | null>(null)
  const [financing,    setFinancing]    = useState<string | null>(null)
  const [contactMedium, setContactMedium] = useState<string | null>(null)
  const [callbackDays, setCallbackDays] = useState<number | null>(null)
  const [wantsSlot,    setWantsSlot]    = useState<boolean | null>(null)

  const [submitting, setSubmitting] = useState(false)
  const [error,      setError]      = useState<string | null>(null)
  const [done,       setDone]       = useState(false)

  function normalizePhone(raw: string): string {
    let p = raw.replace(/[\s\-()]/g, '')
    if (p.startsWith('+91')) p = p.slice(3)
    return p
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!source) { setError('Please select how you heard about us.'); return }

    const normalizedPhone = normalizePhone(phone)
    if (!/^[6-9]\d{9}$/.test(normalizedPhone)) {
      setError('Please enter a valid 10-digit Indian mobile number (e.g. +91 98765 43210).')
      return
    }

    setError(null)
    setSubmitting(true)
    try {
      await addLead({
        data: {
          name:                  name.trim(),
          phone:                 normalizedPhone,
          source:                source,
          interest:              treatment,
          email:                 email.trim() || undefined,
          city:                  city.trim()  || undefined,
          financing:             financing     ?? undefined,
          buy_timeline_days:     timeline      ?? undefined,
          purchase_reason:       reason        ?? undefined,
          patient_history:       history       ?? undefined,
          consultation_requested: wantsSlot    ?? undefined,
          contact_medium:        contactMedium ?? undefined,
          callback_days:         callbackDays  ?? undefined,
        },
      })
      setDone(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="flex min-h-screen items-start justify-center bg-[#f7f7fb] px-4 py-12">
      <div className="w-full max-w-[480px]">

        {/* Brand mark */}
        <div className="mb-7 flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 to-brand-700 text-base font-bold text-white">
            V
          </div>
          <div>
            <p className="text-[15px] font-semibold text-ink-900">Vignesh Hair &amp; Skin Clinic</p>
            <p className="text-xs text-ink-400">Pondicherry · Free Consultation</p>
          </div>
        </div>

        {/* Card */}
        <div className="rounded-2xl border border-line-200 bg-white shadow-[0_1px_2px_rgba(20,20,43,0.04)]">

          {/* ── Success screen ──────────────────────────────────── */}
          {done ? (
            <div className="flex flex-col items-center gap-4 px-8 py-14 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-success-50">
                <CheckCircle2 className="h-7 w-7 text-success-500" />
              </div>
              <div>
                <h2 className="text-[17px] font-semibold text-ink-900">Enquiry Received!</h2>
                <p className="mt-1.5 text-sm text-ink-500">
                  Our team will contact you within 2 hours to confirm your consultation.
                </p>
              </div>
              <div className="mt-1 inline-flex items-center gap-1.5 rounded-full border border-success-500/20 bg-success-50 px-3 py-1.5 text-xs font-semibold text-success-500">
                <Phone className="h-3 w-3" />
                Expect a WhatsApp or call soon
              </div>
            </div>
          ) : (

            /* ── Form ────────────────────────────────────────────── */
            <form onSubmit={handleSubmit} className="flex flex-col gap-5 p-6">

              {/* Section 1 */}
              <SectionLabel>Your Details</SectionLabel>

              {/* Name + Phone */}
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-ink-900">
                    Full Name <span className="text-danger-500">*</span>
                  </label>
                  <input
                    className={inputClass}
                    type="text"
                    placeholder="e.g. Priya Krishnan"
                    value={name}
                    onChange={e => setName(e.target.value)}
                    required
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-ink-900">
                    Phone <span className="text-danger-500">*</span>
                  </label>
                  <input
                    className={inputClass}
                    type="tel"
                    placeholder="+91 98765 43210"
                    value={phone}
                    onChange={e => setPhone(e.target.value)}
                    required
                  />
                </div>
              </div>

              {/* Email */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-ink-900">
                  Email <span className="text-xs font-normal text-ink-400">(optional)</span>
                </label>
                <input
                  className={inputClass}
                  type="email"
                  placeholder="yourname@email.com"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                />
              </div>

              {/* Treatment */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-ink-900">
                  Treatment Interest <span className="text-danger-500">*</span>
                </label>
                <div className="relative">
                  <select
                    className={selectClass}
                    value={treatment}
                    onChange={e => setTreatment(e.target.value)}
                    required
                  >
                    <option value="" disabled>Select a treatment…</option>
                    {TREATMENTS.map(t => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                  <svg className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-400" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <polyline points="6 9 12 15 18 9" />
                  </svg>
                </div>
              </div>

              {/* Source chips */}
              <ChipGroup
                label="How did you hear about us?"
                required
                options={SOURCES}
                value={source}
                onChange={setSource}
              />

              {/* City */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-ink-900">
                  City <span className="text-xs font-normal text-ink-400">(optional)</span>
                </label>
                <input
                  className={inputClass}
                  type="text"
                  placeholder="e.g. Pondicherry"
                  value={city}
                  onChange={e => setCity(e.target.value)}
                />
              </div>

              {/* ── Divider ── */}
              <div className="border-t border-line-200 pt-1">
                <SectionLabel>Help us prepare for your visit</SectionLabel>
                <p className="mt-1 text-xs text-ink-400">Takes 30 seconds — helps us give better advice.</p>
              </div>

              {/* When to start */}
              <ChipGroup
                label="When do you want to start treatment?"
                options={TIMELINES}
                value={timeline}
                onChange={setTimeline}
              />

              {/* Reason */}
              <ChipGroup
                label="Why are you looking for treatment now?"
                options={REASONS}
                value={reason}
                onChange={setReason}
              />

              {/* History */}
              <ChipGroup
                label="Have you visited us or tried treatment before?"
                options={HISTORY}
                value={history}
                onChange={setHistory}
              />

              {/* Financing */}
              <ChipGroup
                label="Budget / payment plan"
                options={FINANCING}
                value={financing}
                onChange={setFinancing}
              />

              {/* Contact preference */}
              <ChipGroup
                label="How would you like us to contact you?"
                options={CONTACT_MEDIUM}
                value={contactMedium}
                onChange={setContactMedium}
              />

              {/* Callback timing */}
              <ChipGroup
                label="Best time to reach you"
                options={CALLBACK}
                value={callbackDays}
                onChange={setCallbackDays}
              />

              {/* Book slot */}
              <div className="flex flex-col gap-2">
                <label className="text-xs font-semibold text-ink-900">
                  Would you like to book a free consultation slot?
                </label>
                <div className="flex gap-2">
                  {[
                    { value: true,  label: 'Yes, book a slot' },
                    { value: false, label: 'Just enquiring for now' },
                  ].map(o => (
                    <button
                      key={String(o.value)}
                      type="button"
                      onClick={() => setWantsSlot(o.value)}
                      className={clsx(
                        'inline-flex h-8 flex-1 items-center justify-center rounded-full border text-xs font-semibold transition',
                        wantsSlot === o.value
                          ? 'border-brand-500 bg-brand-50 text-brand-500'
                          : 'border-line-200 bg-white text-ink-500 hover:border-brand-500 hover:text-brand-500',
                      )}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Error */}
              {error && (
                <p className="rounded-lg bg-danger-50 px-3.5 py-2.5 text-sm text-danger-500">{error}</p>
              )}

              {/* Submit */}
              <div className="border-t border-line-200 pt-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-500 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-600 active:scale-[.98] disabled:opacity-60"
                >
                  {submitting
                    ? <><Loader2 className="h-4 w-4 animate-spin" />Submitting…</>
                    : <><Phone className="h-4 w-4" />Request Consultation</>
                  }
                </button>
              </div>

              <p className="flex items-center justify-center gap-1.5 text-[11px] text-ink-400">
                <Lock className="h-3 w-3" />
                Your details are private and never shared.
              </p>

            </form>
          )}
        </div>

        {/* Trust row */}
        <div className="mt-5 flex flex-wrap justify-center gap-5 text-xs text-ink-400">
          <span className="flex items-center gap-1">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
            No login needed
          </span>
          <span className="flex items-center gap-1">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>
            Reply within 2 hours
          </span>
          <span className="flex items-center gap-1">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="20 6 9 17 4 12"/></svg>
            Free consultation
          </span>
        </div>

      </div>
    </div>
  )
}
