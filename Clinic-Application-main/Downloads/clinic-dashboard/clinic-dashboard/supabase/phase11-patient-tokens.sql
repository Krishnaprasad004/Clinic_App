-- Patient magic-link tokens for the SMS tracking flow.
-- After an appointment is booked, a token is generated and sent via SMS.
-- The patient opens /track?token=xxx to see their appointment + history.

create table if not exists public.patient_tokens (
  id         uuid primary key default gen_random_uuid(),
  token      text unique not null,
  patient_id uuid not null references public.patients (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days',
  last_used_at timestamptz
);

alter table public.patient_tokens enable row level security;

-- Only service role (server-side) can read/write tokens — never exposed to browser
-- No RLS policies needed for authenticated users; server uses service key directly.

-- Index for fast token lookups
create index if not exists patient_tokens_token_idx on public.patient_tokens (token);
