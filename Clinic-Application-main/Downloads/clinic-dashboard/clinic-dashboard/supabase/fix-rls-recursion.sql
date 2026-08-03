-- Fix: infinite recursion between patients ↔ appointments RLS policies.
--
-- Root cause:
--   patients_select_doctor  → queries appointments (triggers appointments RLS)
--   appointments_select_patient → queries patients  (triggers patients RLS)  ← loop
--
-- Solution: two security-definer helper functions that run with elevated
-- privileges and bypass RLS on the table they query, acting as "firebreaks".

-- ---------------------------------------------------------------------------
-- Helper 1: called by patients_select_doctor
-- Bypasses RLS on appointments to check if THIS doctor has the patient.
-- ---------------------------------------------------------------------------
create or replace function public.doctor_has_patient(patient_uuid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from appointments
    where patient_id = patient_uuid
      and doctor_id = public.current_doctor_id()
  )
$$;

-- ---------------------------------------------------------------------------
-- Helper 2: called by appointments_select_patient and appointments_insert_patient
-- Bypasses RLS on patients to check if the appointment belongs to the caller.
-- ---------------------------------------------------------------------------
create or replace function public.appointment_patient_is_me(patient_uuid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from patients
    where id = patient_uuid
      and patient_user_id = auth.uid()
  )
$$;

-- ---------------------------------------------------------------------------
-- Drop the 3 policies that form the cycle
-- ---------------------------------------------------------------------------
drop policy if exists patients_select_doctor        on patients;
drop policy if exists appointments_select_patient   on appointments;
drop policy if exists appointments_insert_patient   on appointments;

-- ---------------------------------------------------------------------------
-- Recreate without cross-table RLS calls
-- ---------------------------------------------------------------------------
create policy patients_select_doctor on patients
  for select using (
    public.current_role() = 'doctor'
    and public.doctor_has_patient(patients.id)
  );

create policy appointments_select_patient on appointments
  for select using (
    public.current_role() = 'patient'
    and public.appointment_patient_is_me(appointments.patient_id)
  );

create policy appointments_insert_patient on appointments
  for insert with check (
    public.current_role() = 'patient'
    and status = 'Pending'
    and public.appointment_patient_is_me(appointments.patient_id)
  );

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
grant execute on function public.doctor_has_patient(uuid)          to authenticated;
grant execute on function public.appointment_patient_is_me(uuid)   to authenticated;
