interface StatusConfig {
  label: string
  color: string
  bg: string
}

const STATUS_MAP: Record<string, StatusConfig> = {
  Confirmed: { label: 'Confirmed', color: '#0f9d6b', bg: '#e6f6ef' },
  'Booked by AI': { label: 'Booked by AI', color: '#4f46e5', bg: '#eef0fe' },
  Pending: { label: 'Pending', color: '#d68b00', bg: '#fcf3e0' },
  Scheduled: { label: 'Scheduled', color: '#4f46e5', bg: '#eef0fe' },
  Draft: { label: 'Draft', color: '#d68b00', bg: '#fcf3e0' },
  Published: { label: 'Published', color: '#0f9d6b', bg: '#e6f6ef' },
  Failed: { label: 'Failed', color: '#e23b54', bg: '#fdebee' },
  Available: { label: 'Available', color: '#0f9d6b', bg: '#e6f6ef' },
  'In consult': { label: 'In consult', color: '#d68b00', bg: '#fcf3e0' },
  'On leave': { label: 'On leave', color: '#71748c', bg: '#f4f5f9' },
  Missed: { label: 'Missed', color: '#e23b54', bg: '#fdebee' },
  new: { label: 'New', color: '#d68b00', bg: '#fcf3e0' },
  contacted: { label: 'Contacted', color: '#2563eb', bg: '#e7eefc' },
  followup: { label: 'Follow-up', color: '#7c3aed', bg: '#f0e9fd' },
  converted: { label: 'Converted', color: '#0f9d6b', bg: '#e6f6ef' },
  booked: { label: 'Booked', color: '#4f46e5', bg: '#eef0fe' },
  info: { label: 'Info', color: '#0f9d6b', bg: '#e6f6ef' },
  updated: { label: 'Updated', color: '#0f9d6b', bg: '#e6f6ef' },
  missed: { label: 'Missed', color: '#e23b54', bg: '#fdebee' },
  'Clinic visit': { label: 'Clinic visit', color: '#6b6f8a', bg: '#f4f5f9' },
  'AI extracted': { label: 'AI extracted', color: '#4f46e5', bg: '#eef0fe' },
}

export function StatusBadge({ status }: { status: string }) {
  const cfg = STATUS_MAP[status] ?? { label: status, color: '#6b6f8a', bg: '#f4f5f9' }
  return (
    <span
      className="inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold"
      style={{ color: cfg.color, backgroundColor: cfg.bg }}
    >
      {cfg.label}
    </span>
  )
}
