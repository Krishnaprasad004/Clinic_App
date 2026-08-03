-- Phase 14: Staff Leave (front_desk / admin leave — doctor leave already
-- lives in doctor_leave, created by phase9-smart-assignment.sql).
-- Run this in the Supabase SQL editor AFTER schema.sql + phase9 have been applied.

create table if not exists staff_leave (
  id         uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles (id) on delete cascade,
  leave_date date not null,
  reason     text,
  created_at timestamptz not null default now(),
  unique (profile_id, leave_date)
);

alter table staff_leave enable row level security;

-- Open SELECT for all staff (needed for the leave calendar view).
create policy sl_select_all on staff_leave for select using (true);

-- Admin manages everyone's leave.
create policy sl_all_admin on staff_leave for all
  using (public.current_role() = 'admin')
  with check (public.current_role() = 'admin');

-- front_desk can manage their own leave rows.
create policy sl_own_front_desk on staff_leave for all
  using (public.current_role() = 'front_desk' and profile_id = auth.uid())
  with check (public.current_role() = 'front_desk' and profile_id = auth.uid());

grant select on staff_leave to anon, authenticated;
grant all    on staff_leave to authenticated;
