// Domain types for the clinic dashboard.
// Field names mirror the Postgres columns these will be read from once
// src/data/mock.ts is swapped out for real Supabase queries.

export type Platform = 'instagram' | 'facebook' | 'google' | 'whatsapp' | 'youtube'

export interface PlatformMeta {
  label: string
  color: string
  initial: string
}

export const PLATFORMS_META: Record<Platform, PlatformMeta> = {
  instagram: { label: 'Instagram', color: '#d6256b', initial: 'I' },
  facebook: { label: 'Facebook', color: '#2563eb', initial: 'F' },
  google: { label: 'Google', color: '#ea4335', initial: 'G' },
  whatsapp: { label: 'WhatsApp', color: '#16a34a', initial: 'W' },
  youtube: { label: 'YouTube', color: '#ef4444', initial: 'Y' },
}

export interface PlatformStats {
  platform: Platform
  followers: number
  growth_pct: number
}

// ---------------------------------------------------------------------------
// Leads
// ---------------------------------------------------------------------------

export type LeadStatus = 'new' | 'contacted' | 'followup' | 'converted'

export interface Lead {
  id: string
  name: string
  initials: string
  source: Platform
  interest: string
  status: LeadStatus
  last_contact_at: string // ISO timestamp
  next_action: string
  phone: string
}

// ---------------------------------------------------------------------------
// Doctors
// ---------------------------------------------------------------------------

export type DoctorStatus = 'Available' | 'In consult' | 'On leave'

export interface Doctor {
  id: string
  name: string
  specialty: string
  status: DoctorStatus
  next_free_at: string // ISO timestamp
  color: string
  initials: string
}

// ---------------------------------------------------------------------------
// Appointments
// ---------------------------------------------------------------------------

export type AppointmentStatus = 'Confirmed' | 'Booked by AI' | 'Pending'

export interface ScheduleEntry {
  id: string
  scheduled_at: string // ISO timestamp
  patient: string
  service: string
  doctor: string
  status: AppointmentStatus
}

// ---------------------------------------------------------------------------
// Patients
// ---------------------------------------------------------------------------

export type PatientTag = 'Hair' | 'Skin'

export type HistorySource = 'Clinic visit' | 'AI extracted'

export interface MedicalHistoryEntry {
  id: string
  date: string // ISO date
  doctor: string
  diagnosis: string
  source: HistorySource
  medications: Array<string>
}

export interface Patient {
  id: string
  name: string
  age: number
  phone: string
  tag: PatientTag
  initials: string
  history: Array<MedicalHistoryEntry>
}

// ---------------------------------------------------------------------------
// Social Studio
// ---------------------------------------------------------------------------

export type PostStatus = 'Scheduled' | 'Draft' | 'Published' | 'Failed'

export interface ScheduledPost {
  id: string
  text: string
  platforms: Array<Platform>
  scheduled_at: string // ISO timestamp
  status: PostStatus
}

// ---------------------------------------------------------------------------
// AI Receptionist
// ---------------------------------------------------------------------------

export interface AiBooking {
  id: string
  name: string
  initials: string
  service: string
  doctor: string
  scheduled_at: string // ISO timestamp
}

export type CallOutcome = 'booked' | 'info' | 'updated' | 'missed'

export interface RecentCall {
  id: string
  name: string
  summary: string
  occurred_at: string // ISO timestamp
  outcome: CallOutcome
}

export interface RecentUpload {
  id: string
  patient: string
  description: string
  uploaded_at: string // ISO timestamp
}

export interface TranscriptMessage {
  id: string
  speaker: 'ai' | 'caller'
  text: string
}
