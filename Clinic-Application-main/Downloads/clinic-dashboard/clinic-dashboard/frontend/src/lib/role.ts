import type { UserRole } from './auth-types'

// The Sidebar only ever renders for staff — patients are routed to the
// separate patient portal before the staff layout mounts — so its nav-item
// gating only needs to reason about the non-patient roles.
export type Role = Exclude<UserRole, 'patient'>
