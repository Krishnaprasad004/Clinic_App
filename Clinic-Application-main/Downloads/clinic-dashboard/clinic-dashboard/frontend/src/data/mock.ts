// Sample data for an Indian hair & skin clinic. Shapes match src/data/types.ts
// exactly so this module can be deleted and replaced with Supabase queries
// (e.g. `supabase.from('leads').select('*')`) without touching any component.

import type {
  AiBooking,
  Doctor,
  Lead,
  MedicalHistoryEntry,
  Patient,
  PlatformStats,
  RecentCall,
  RecentUpload,
  ScheduleEntry,
  ScheduledPost,
  TranscriptMessage,
} from './types'

function todayAt(hours: number, minutes: number): string {
  const d = new Date()
  d.setHours(hours, minutes, 0, 0)
  return d.toISOString()
}

function daysAgo(days: number, hours = 9, minutes = 0): string {
  const d = new Date()
  d.setDate(d.getDate() - days)
  d.setHours(hours, minutes, 0, 0)
  return d.toISOString()
}

function daysFromNow(days: number, hours = 9, minutes = 0): string {
  return daysAgo(-days, hours, minutes)
}

function hoursAgo(hours: number): string {
  const d = new Date()
  d.setHours(d.getHours() - hours)
  return d.toISOString()
}

// ---------------------------------------------------------------------------
// Doctors
// ---------------------------------------------------------------------------

export const doctors: Array<Doctor> = [
  {
    id: 'doc-vignesh',
    name: 'Dr. Vignesh R',
    specialty: 'Trichologist - Hair',
    status: 'In consult',
    next_free_at: todayAt(12, 30),
    color: '#4f46e5',
    initials: 'VR',
  },
  {
    id: 'doc-anjali',
    name: 'Dr. Anjali Menon',
    specialty: 'Dermatologist - Skin',
    status: 'Available',
    next_free_at: todayAt(9, 0),
    color: '#d6256b',
    initials: 'AM',
  },
  {
    id: 'doc-karthik',
    name: 'Dr. Karthik S',
    specialty: 'Cosmetologist',
    status: 'Available',
    next_free_at: todayAt(9, 0),
    color: '#0f9d6b',
    initials: 'KS',
  },
  {
    id: 'doc-priya',
    name: 'Dr. Priya N',
    specialty: 'Aesthetic physician',
    status: 'On leave',
    next_free_at: daysFromNow(1, 9, 0),
    color: '#71748c',
    initials: 'PN',
  },
]

// ---------------------------------------------------------------------------
// Today's schedule
// ---------------------------------------------------------------------------

export const scheduleToday: Array<ScheduleEntry> = [
  {
    id: 'appt-1',
    scheduled_at: todayAt(9, 30),
    patient: 'Joseph Mathew',
    service: 'PRP hair session',
    doctor: 'Dr. Vignesh R',
    status: 'Confirmed',
  },
  {
    id: 'appt-2',
    scheduled_at: todayAt(10, 15),
    patient: 'Meera Joseph',
    service: 'Acne follow-up',
    doctor: 'Dr. Anjali Menon',
    status: 'Confirmed',
  },
  {
    id: 'appt-3',
    scheduled_at: todayAt(11, 30),
    patient: 'Rahul Nair',
    service: 'Hair loss consult',
    doctor: 'Dr. Vignesh R',
    status: 'Booked by AI',
  },
  {
    id: 'appt-4',
    scheduled_at: todayAt(12, 0),
    patient: 'Aisha Khan',
    service: 'Melasma review',
    doctor: 'Dr. Karthik S',
    status: 'Confirmed',
  },
  {
    id: 'appt-5',
    scheduled_at: todayAt(14, 30),
    patient: 'Sandeep Rao',
    service: 'Transplant review',
    doctor: 'Dr. Vignesh R',
    status: 'Pending',
  },
]

// ---------------------------------------------------------------------------
// Leads
// ---------------------------------------------------------------------------

export const leads: Array<Lead> = [
  {
    id: 'lead-1',
    name: 'Priya Sharma',
    initials: 'PS',
    source: 'instagram',
    interest: 'PRP hair therapy',
    status: 'new',
    last_contact_at: hoursAgo(2),
    next_action: 'First call',
    phone: '+91 98xxx xx521',
  },
  {
    id: 'lead-2',
    name: 'Arjun Menon',
    initials: 'AM',
    source: 'facebook',
    interest: 'Hair transplant',
    status: 'contacted',
    last_contact_at: daysAgo(1, 16, 0),
    next_action: 'Send pricing & slots',
    phone: '+91 99xxx xx310',
  },
  {
    id: 'lead-3',
    name: 'Fatima Rahman',
    initials: 'FR',
    source: 'google',
    interest: 'Acne treatment',
    status: 'followup',
    last_contact_at: daysAgo(3, 11, 30),
    next_action: 'Follow-up call today',
    phone: '+91 97xxx xx890',
  },
  {
    id: 'lead-4',
    name: 'Karan Patel',
    initials: 'KP',
    source: 'whatsapp',
    interest: 'Laser hair removal',
    status: 'new',
    last_contact_at: hoursAgo(5),
    next_action: 'First call',
    phone: '+91 90xxx xx120',
  },
  {
    id: 'lead-5',
    name: 'Divya Nair',
    initials: 'DN',
    source: 'instagram',
    interest: 'Skin peel',
    status: 'converted',
    last_contact_at: daysAgo(7, 10, 0),
    next_action: 'Booked consult',
    phone: '+91 98xxx xx765',
  },
  {
    id: 'lead-6',
    name: 'Rohit Das',
    initials: 'RD',
    source: 'youtube',
    interest: 'Dandruff treatment',
    status: 'contacted',
    last_contact_at: daysAgo(2, 18, 0),
    next_action: 'Share before/after',
    phone: '+91 96xxx xx540',
  },
]

// ---------------------------------------------------------------------------
// Patients
// ---------------------------------------------------------------------------

const meeraHistory: Array<MedicalHistoryEntry> = [
  {
    id: 'mh-1',
    date: daysAgo(18),
    doctor: 'Dr. Anjali Menon',
    diagnosis: 'Mild inflammatory acne',
    source: 'Clinic visit',
    medications: ['Adapalene 0.1% gel - nightly', 'Clindamycin gel - morning'],
  },
  {
    id: 'mh-2',
    date: daysAgo(59),
    doctor: 'Dr. Anjali Menon',
    diagnosis: 'Skin allergy follow-up',
    source: 'Clinic visit',
    medications: ['Levocetirizine 5mg - nightly'],
  },
]

const sandeepHistory: Array<MedicalHistoryEntry> = [
  {
    id: 'mh-3',
    date: daysAgo(10),
    doctor: 'Dr. Vignesh R',
    diagnosis: 'Androgenetic alopecia (Grade 3)',
    source: 'Clinic visit',
    medications: ['Minoxidil 5% - twice daily', 'Finasteride 1mg - once daily'],
  },
]

const aishaHistory: Array<MedicalHistoryEntry> = [
  {
    id: 'mh-4',
    date: daysAgo(22),
    doctor: 'Dr. Karthik S',
    diagnosis: 'Melasma (cheeks)',
    source: 'Clinic visit',
    medications: ['Hydroquinone 4% cream - nightly', 'SPF 50 sunscreen - daily'],
  },
]

const vikramHistory: Array<MedicalHistoryEntry> = [
  {
    id: 'mh-5',
    date: daysAgo(15),
    doctor: 'Dr. Vignesh R',
    diagnosis: 'Telogen effluvium',
    source: 'Clinic visit',
    medications: ['Biotin 10mg - daily', 'Ketoconazole 2% shampoo - 2x/week'],
  },
]

export const patients: Array<Patient> = [
  {
    id: 'pat-1',
    name: 'Meera Joseph',
    age: 28,
    phone: '+91 98xxx xx210',
    tag: 'Skin',
    initials: 'MJ',
    history: meeraHistory,
  },
  {
    id: 'pat-2',
    name: 'Sandeep Rao',
    age: 41,
    phone: '+91 99xxx xx781',
    tag: 'Hair',
    initials: 'SR',
    history: sandeepHistory,
  },
  {
    id: 'pat-3',
    name: 'Aisha Khan',
    age: 33,
    phone: '+91 97xxx xx420',
    tag: 'Skin',
    initials: 'AK',
    history: aishaHistory,
  },
  {
    id: 'pat-4',
    name: 'Vikram Das',
    age: 36,
    phone: '+91 90xxx xx192',
    tag: 'Hair',
    initials: 'VD',
    history: vikramHistory,
  },
]

// ---------------------------------------------------------------------------
// Social Studio
// ---------------------------------------------------------------------------

export const platformStats: Array<PlatformStats> = [
  { platform: 'instagram', followers: 8240, growth_pct: 3.9 },
  { platform: 'facebook', followers: 5610, growth_pct: 2.3 },
  { platform: 'google', followers: 1940, growth_pct: 3.4 },
  { platform: 'whatsapp', followers: 3180, growth_pct: 6.9 },
  { platform: 'youtube', followers: 920, growth_pct: 4.7 },
]

export const scheduledPosts: Array<ScheduledPost> = [
  {
    id: 'post-1',
    text: '3-month PRP hair regrowth - patient before & after results',
    platforms: ['instagram', 'facebook'],
    scheduled_at: daysAgo(0, 18, 0),
    status: 'Scheduled',
  },
  {
    id: 'post-2',
    text: 'Monsoon skin care: 5 dermatologist tips from Dr. Anjali',
    platforms: ['instagram', 'google'],
    scheduled_at: daysFromNow(1, 10, 0),
    status: 'Scheduled',
  },
  {
    id: 'post-3',
    text: 'Festive offer: 20% off your first laser session',
    platforms: ['facebook', 'whatsapp'],
    scheduled_at: daysFromNow(2, 9, 0),
    status: 'Draft',
  },
  {
    id: 'post-4',
    text: 'Reel: how a hair transplant actually works',
    platforms: ['instagram', 'youtube'],
    scheduled_at: daysFromNow(4, 17, 0),
    status: 'Scheduled',
  },
  {
    id: 'post-5',
    text: 'Patient story: clear skin in 8 weeks',
    platforms: ['instagram', 'facebook'],
    scheduled_at: daysFromNow(9, 11, 0),
    status: 'Scheduled',
  },
  {
    id: 'post-6',
    text: 'Q&A: dandruff myths with Dr. Vignesh',
    platforms: ['youtube'],
    scheduled_at: daysFromNow(14, 18, 0),
    status: 'Draft',
  },
]

// ---------------------------------------------------------------------------
// AI Receptionist
// ---------------------------------------------------------------------------

export const aiBookings: Array<AiBooking> = [
  {
    id: 'ai-booking-1',
    name: 'Meera Joseph',
    initials: 'MJ',
    service: 'Acne consultation',
    doctor: 'Dr. Anjali Menon',
    scheduled_at: todayAt(14, 30),
  },
  {
    id: 'ai-booking-2',
    name: 'Sandeep Rao',
    initials: 'SR',
    service: 'Hair transplant review',
    doctor: 'Dr. Vignesh R',
    scheduled_at: todayAt(17, 15),
  },
]

export const recentCalls: Array<RecentCall> = [
  {
    id: 'call-1',
    name: 'Rahul Nair',
    summary: 'Booked hair loss consult',
    occurred_at: hoursAgo(1),
    outcome: 'booked',
  },
  {
    id: 'call-2',
    name: 'Unknown caller',
    summary: 'Asked about clinic timings',
    occurred_at: hoursAgo(2),
    outcome: 'info',
  },
  {
    id: 'call-3',
    name: 'Lakshmi P',
    summary: 'Rescheduled appointment',
    occurred_at: hoursAgo(3),
    outcome: 'updated',
  },
  {
    id: 'call-4',
    name: 'Unknown caller',
    summary: 'Dropped / no response',
    occurred_at: hoursAgo(4),
    outcome: 'missed',
  },
]

export const recentUploads: Array<RecentUpload> = [
  {
    id: 'upload-1',
    patient: 'Meera Joseph',
    description: 'Acne prescription',
    uploaded_at: hoursAgo(0),
  },
  {
    id: 'upload-2',
    patient: 'Sandeep Rao',
    description: 'Lab report - vitamin panel',
    uploaded_at: hoursAgo(1),
  },
  {
    id: 'upload-3',
    patient: 'Aisha Khan',
    description: 'Melasma prescription',
    uploaded_at: hoursAgo(3),
  },
]

export const callTranscript: Array<TranscriptMessage> = [
  {
    id: 'msg-1',
    speaker: 'ai',
    text: "Thanks for calling Vignesh Hair & Skin Clinic. The front desk is busy, so I'm Vera, the clinic's AI assistant. How can I help?",
  },
  {
    id: 'msg-2',
    speaker: 'caller',
    text: "Hi, I'd like to book a consultation for hair loss.",
  },
  {
    id: 'msg-3',
    speaker: 'ai',
    text: 'Of course. Dr. Vignesh, our trichologist, has openings tomorrow at 11:30 AM and 4:00 PM. Which works for you?',
  },
  {
    id: 'msg-4',
    speaker: 'caller',
    text: '11:30 is good.',
  },
  {
    id: 'msg-5',
    speaker: 'ai',
    text: 'Great. May I have your name and mobile number to confirm?',
  },
  {
    id: 'msg-6',
    speaker: 'caller',
    text: 'Rahul Nair, nine eight... double two one zero.',
  },
  {
    id: 'msg-7',
    speaker: 'ai',
    text: "Thank you, Rahul. You're confirmed with Dr. Vignesh tomorrow at 11:30 AM. I've added it to the system and a reminder will be texted to you.",
  },
  {
    id: 'msg-8',
    speaker: 'caller',
    text: 'Perfect, thanks!',
  },
]
