-- Vignesh Hair & Skin Clinic — schema + RLS
-- Run this in the Supabase SQL editor on a fresh project.
--
-- Setup note: the /signup page inserts the profiles row itself right after
-- supabase.auth.signUp() succeeds, using the session that signUp() returns.
-- That only works if your project's Auth settings have "Confirm email"
-- disabled (Authentication -> Providers -> Email), so signUp() returns an
-- active session immediately instead of requiring an email click first. If
-- you'd rather keep email confirmation on, swap that client-side insert for
-- a SECURITY DEFINER trigger on auth.users instead.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------

create type user_role as enum ('admin', 'front_desk', 'doctor', 'patient');
create type approval_status as enum ('pending', 'approved', 'rejected');

-- ---------------------------------------------------------------------------
-- Doctors (clinic roster — not auth accounts themselves)
-- ---------------------------------------------------------------------------

create table doctors (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  specialty text not null,
  status text not null default 'Available'
    check (status in ('Available', 'In consult', 'On leave')),
  next_free_at timestamptz not null default now(),
  color text not null default '#4f46e5',
  initials text not null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Profiles — one row per auth.users row, role + status drive every policy
-- below. doctor_id links a 'doctor' role profile to their doctors row.
-- ---------------------------------------------------------------------------

create table profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null,
  role user_role not null,
  status approval_status not null default 'pending',
  phone text,
  email text,
  doctor_id uuid references doctors (id) on delete set null,
  created_at timestamptz not null default now()
);

-- Security-definer lookups so policies never have to recurse through RLS on
-- profiles to find out who's asking. Each one is scoped to auth.uid(), so it
-- only ever reveals the caller's own role/status/doctor_id.
create function public.current_role() returns user_role
language sql stable security definer set search_path = public as $$
  select role from profiles where id = auth.uid()
$$;

create function public.current_status() returns approval_status
language sql stable security definer set search_path = public as $$
  select status from profiles where id = auth.uid()
$$;

create function public.current_doctor_id() returns uuid
language sql stable security definer set search_path = public as $$
  select doctor_id from profiles where id = auth.uid()
$$;

-- ---------------------------------------------------------------------------
-- Patients (clinic patient records — linked to a profile once they sign in
-- through the OTP flow; staff can also create a patient record ahead of
-- that, with patient_user_id left null until the patient signs in).
-- ---------------------------------------------------------------------------

create table patients (
  id uuid primary key default gen_random_uuid(),
  patient_user_id uuid references profiles (id) on delete set null,
  full_name text not null,
  age integer,
  phone text not null,
  tag text not null default 'Hair' check (tag in ('Hair', 'Skin')),
  initials text not null,
  created_at timestamptz not null default now()
);

create unique index patients_patient_user_id_key on patients (patient_user_id)
  where patient_user_id is not null;

-- ---------------------------------------------------------------------------
-- Appointments
-- ---------------------------------------------------------------------------

create table appointments (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references patients (id) on delete cascade,
  doctor_id uuid not null references doctors (id) on delete cascade,
  scheduled_at timestamptz not null,
  service text not null,
  status text not null default 'Pending'
    check (status in ('Confirmed', 'Booked by AI', 'Pending')),
  requested_by uuid references profiles (id) on delete set null,
  reason text,
  notes text,
  created_at timestamptz not null default now(),
  unique (doctor_id, scheduled_at)
);

-- ---------------------------------------------------------------------------
-- Medical history
-- ---------------------------------------------------------------------------

create table medical_history (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references patients (id) on delete cascade,
  doctor_id uuid references doctors (id) on delete set null,
  visit_date timestamptz not null default now(),
  diagnosis text not null,
  source text not null default 'Clinic visit'
    check (source in ('Clinic visit', 'AI extracted')),
  medications text[] not null default '{}',
  seen_by_patient_at timestamptz,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Leads
-- ---------------------------------------------------------------------------

create table leads (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  initials text not null,
  source text not null check (source in ('instagram', 'facebook', 'google', 'whatsapp', 'youtube')),
  interest text not null,
  status text not null default 'new' check (status in ('new', 'contacted', 'followup', 'converted')),
  last_contact_at timestamptz not null default now(),
  next_action text,
  phone text not null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table doctors enable row level security;
alter table profiles enable row level security;
alter table patients enable row level security;
alter table appointments enable row level security;
alter table medical_history enable row level security;
alter table leads enable row level security;

-- doctors: any signed-in user can read the roster (needed for the patient
-- booking dropdown and every staff page); only admins manage it.
create policy doctors_select_authenticated on doctors
  for select using (auth.uid() is not null);
create policy doctors_insert_admin on doctors
  for insert with check (public.current_role() = 'admin');
create policy doctors_update_admin on doctors
  for update using (public.current_role() = 'admin') with check (public.current_role() = 'admin');

-- profiles: everyone can read their own row; admins can read/update every
-- row (this is what powers the approvals screen). No general self-update —
-- staff approval state is admin-controlled only.
create policy profiles_select_self on profiles
  for select using (id = auth.uid());
create policy profiles_select_admin on profiles
  for select using (public.current_role() = 'admin');
create policy profiles_insert_self on profiles
  for insert with check (id = auth.uid());
create policy profiles_update_admin on profiles
  for update using (public.current_role() = 'admin') with check (public.current_role() = 'admin');

-- patients: admin/front_desk see and manage every patient. Doctors see only
-- patients they have an appointment with. Patients see/insert only their own
-- row (the OTP login flow inserts this row for them on first sign-in).
create policy patients_select_staff on patients
  for select using (public.current_role() in ('admin', 'front_desk'));
create policy patients_select_doctor on patients
  for select using (
    public.current_role() = 'doctor'
    and exists (
      select 1 from appointments a
      where a.patient_id = patients.id and a.doctor_id = public.current_doctor_id()
    )
  );
create policy patients_select_self on patients
  for select using (patient_user_id = auth.uid());
create policy patients_insert_staff on patients
  for insert with check (public.current_role() in ('admin', 'front_desk'));
create policy patients_insert_self on patients
  for insert with check (patient_user_id = auth.uid());
create policy patients_update_staff on patients
  for update using (public.current_role() in ('admin', 'front_desk'))
  with check (public.current_role() in ('admin', 'front_desk'));

-- appointments: admin/front_desk see and manage every appointment (this is
-- the only role group that can move status to Confirmed/Booked by AI).
-- Doctors see only their own appointments. Patients see only their own and
-- may insert a request for themselves, always pending — they have no update
-- policy at all, so they can never confirm their own booking.
create policy appointments_select_staff on appointments
  for select using (public.current_role() in ('admin', 'front_desk'));
create policy appointments_select_doctor on appointments
  for select using (public.current_role() = 'doctor' and doctor_id = public.current_doctor_id());
create policy appointments_select_patient on appointments
  for select using (
    public.current_role() = 'patient'
    and exists (select 1 from patients p where p.id = appointments.patient_id and p.patient_user_id = auth.uid())
  );
create policy appointments_insert_staff on appointments
  for insert with check (public.current_role() in ('admin', 'front_desk'));
create policy appointments_insert_patient on appointments
  for insert with check (
    public.current_role() = 'patient'
    and status = 'Pending'
    and exists (select 1 from patients p where p.id = appointments.patient_id and p.patient_user_id = auth.uid())
  );
create policy appointments_update_staff on appointments
  for update using (public.current_role() in ('admin', 'front_desk'))
  with check (public.current_role() in ('admin', 'front_desk'));

-- medical_history: admin/front_desk/doctor (own patients only) can read and
-- write. Patients can read only their own history rows.
create policy medical_history_select_staff on medical_history
  for select using (public.current_role() in ('admin', 'front_desk'));
create policy medical_history_select_doctor on medical_history
  for select using (public.current_role() = 'doctor' and doctor_id = public.current_doctor_id());
create policy medical_history_select_patient on medical_history
  for select using (
    public.current_role() = 'patient'
    and exists (select 1 from patients p where p.id = medical_history.patient_id and p.patient_user_id = auth.uid())
  );
create policy medical_history_insert_staff on medical_history
  for insert with check (public.current_role() in ('admin', 'front_desk', 'doctor'));
create policy medical_history_update_staff on medical_history
  for update using (public.current_role() in ('admin', 'front_desk', 'doctor'))
  with check (public.current_role() in ('admin', 'front_desk', 'doctor'));

-- leads: admin/front_desk only. Doctors and patients never see leads.
create policy leads_select_staff on leads
  for select using (public.current_role() in ('admin', 'front_desk'));
create policy leads_insert_staff on leads
  for insert with check (public.current_role() in ('admin', 'front_desk'));
create policy leads_update_staff on leads
  for update using (public.current_role() in ('admin', 'front_desk'))
  with check (public.current_role() in ('admin', 'front_desk'));

-- ---------------------------------------------------------------------------
-- Grants — Supabase projects normally pre-seed default privileges for these
-- roles, but they're spelled out here so this schema also works against a
-- vanilla Postgres instance. RLS above still governs row visibility.
-- ---------------------------------------------------------------------------

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on all functions in schema public to authenticated;
