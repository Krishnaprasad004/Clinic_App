export type UserRole = 'admin' | 'front_desk' | 'doctor' | 'patient'

export type ApprovalStatus = 'pending' | 'approved' | 'rejected'

export interface Profile {
  id: string
  full_name: string
  role: UserRole
  status: ApprovalStatus
  phone: string | null
  email: string | null
  doctor_id: string | null
  created_at: string
}
