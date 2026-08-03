-- Phase 10: Call logs — stores Vapi end-of-call reports.
-- Run in Supabase SQL editor or via: supabase db query --linked --file supabase/phase10-call-logs.sql

create table if not exists public.call_logs (
  id               uuid        primary key default gen_random_uuid(),
  created_at       timestamptz not null    default now(),
  call_id          text        unique,                -- Vapi call ID (idempotency key)
  caller_phone     text,
  duration_seconds int,
  transcript       text,
  summary          text,
  outcome          text        check (outcome in ('booked', 'no_availability', 'callback_requested', 'failed', 'other')),
  appointment_id   uuid        references public.appointments (id) on delete set null,
  raw_payload      jsonb
);

alter table public.call_logs enable row level security;

-- Staff roles can read call logs
create policy call_logs_select_staff on public.call_logs
  for select using (public.current_role() in ('admin', 'front_desk', 'doctor'));

-- Inserts/updates come from the webhook using the service role key — no RLS policy needed
-- (service role bypasses RLS entirely)

grant select on public.call_logs to authenticated;
