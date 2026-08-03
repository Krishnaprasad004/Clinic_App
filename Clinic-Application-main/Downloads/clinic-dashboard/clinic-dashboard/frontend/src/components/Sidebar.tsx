import { Link, useNavigate, useRouterState } from '@tanstack/react-router'
import clsx from 'clsx'
import {
  CalendarClock,
  Headset,
  LayoutGrid,
  LogOut,
  Megaphone,
  Share2,
  ShieldCheck,
  Target,
  Users,
} from 'lucide-react'
import type { ComponentType } from 'react'
import { useAuth } from '#/lib/auth-context'
import type { Role } from '#/lib/role'

interface NavItem {
  label: string
  to: string
  icon: ComponentType<{ size?: number; className?: string }>
  roles: Array<Role>
  exact?: boolean
}

const NAV_ITEMS: Array<NavItem> = [
  { label: 'Overview', to: '/dashboard', icon: LayoutGrid, roles: ['admin', 'front_desk', 'doctor'], exact: true },
  { label: 'Social', to: '/dashboard/social', icon: Share2, roles: ['admin', 'front_desk'] },
  { label: 'Marketing', to: '/dashboard/marketing', icon: Megaphone, roles: ['admin', 'front_desk'] },
  { label: 'Receptionist', to: '/dashboard/receptionist', icon: Headset, roles: ['admin', 'front_desk'] },
  { label: 'Appointments', to: '/dashboard/appointments', icon: CalendarClock, roles: ['admin', 'front_desk', 'doctor'] },
  { label: 'Leads', to: '/dashboard/leads', icon: Target, roles: ['admin', 'front_desk'] },
  { label: 'Patients', to: '/dashboard/patients', icon: Users, roles: ['admin', 'front_desk', 'doctor'] },
  { label: 'Staff approvals', to: '/dashboard/approvals', icon: ShieldCheck, roles: ['admin'] },
]

export function Sidebar({ role }: { role: Role }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const { profile, signOut } = useAuth()
  const navigate = useNavigate()
  const items = NAV_ITEMS.filter((item) => item.roles.includes(role))

  async function handleSignOut() {
    await signOut()
    void navigate({ to: '/login', replace: true })
  }

  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-line-200 bg-white px-4 py-6">
      <div className="mb-7 flex items-center gap-3 px-2">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-600 text-lg font-bold text-white">
          V
        </div>
        <div className="leading-tight">
          <div className="text-[15px] font-semibold text-ink-900">Vignesh</div>
          <div className="text-[10px] font-semibold tracking-wider text-ink-300">
            HAIR &amp; SKIN CLINIC
          </div>
        </div>
      </div>

      <nav className="flex flex-col gap-1">
        {items.map((item) => {
          const isActive = item.exact ? pathname === item.to : pathname.startsWith(item.to)
          return (
            <Link
              key={item.to}
              to={item.to}
              className={clsx(
                'flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13.5px] font-semibold transition-colors',
                isActive ? 'bg-brand-50 text-brand-600' : 'text-ink-700 hover:bg-line-100',
              )}
            >
              <item.icon size={18} />
              <span>{item.label}</span>
            </Link>
          )
        })}
      </nav>

      <div className="mt-auto border-t border-line-200 pt-4">
        <div className="mb-3 flex items-center gap-3 px-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-bold text-brand-600">
            {profile?.full_name?.[0]?.toUpperCase() ?? '?'}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-semibold text-ink-900">{profile?.full_name}</div>
            <div className="text-[11px] capitalize text-ink-400">{profile?.role?.replace('_', ' ')}</div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void handleSignOut()}
          className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-[13.5px] font-semibold text-ink-700 transition-colors hover:bg-danger-50 hover:text-danger-500"
        >
          <LogOut size={18} />
          <span>Sign out</span>
        </button>
      </div>
    </aside>
  )
}
