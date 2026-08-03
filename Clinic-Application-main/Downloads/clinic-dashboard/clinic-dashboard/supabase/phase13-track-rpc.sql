-- Public RPC function for the /track patient page.
-- Validates the SMS token and returns patient + appointment + history data.
-- Security definer so anon role can call it without touching RLS-protected tables directly.

create or replace function public.get_patient_by_token(p_token text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token_row public.patient_tokens%rowtype;
  v_patient   public.patients%rowtype;
  v_result    json;
begin
  -- Validate token (must exist and not be expired)
  select * into v_token_row
  from public.patient_tokens
  where token = p_token
    and expires_at > now();

  if not found then
    return json_build_object('error', 'Invalid or expired link');
  end if;

  -- Record that the link was used
  update public.patient_tokens
  set last_used_at = now()
  where id = v_token_row.id;

  -- Load patient
  select * into v_patient
  from public.patients
  where id = v_token_row.patient_id;

  if not found then
    return json_build_object('error', 'Patient record not found');
  end if;

  -- Build JSON response
  select json_build_object(
    'patient', json_build_object(
      'full_name', v_patient.full_name,
      'phone',     v_patient.phone,
      'tag',       v_patient.tag
    ),
    'appointments', coalesce((
      select json_agg(row_to_json(a) order by a.scheduled_at desc)
      from (
        select
          ap.id,
          ap.scheduled_at,
          ap.service,
          ap.status,
          ap.reason,
          ap.notes,
          json_build_object('name', d.name, 'specialty', d.specialty) as doctors
        from public.appointments ap
        left join public.doctors d on d.id = ap.doctor_id
        where ap.patient_id = v_patient.id
        order by ap.scheduled_at desc
        limit 20
      ) a
    ), '[]'::json),
    'history', coalesce((
      select json_agg(row_to_json(h) order by h.visit_date desc)
      from (
        select
          mh.id,
          mh.visit_date,
          mh.diagnosis,
          mh.medications,
          mh.source,
          json_build_object('name', d.name) as doctors
        from public.medical_history mh
        left join public.doctors d on d.id = mh.doctor_id
        where mh.patient_id = v_patient.id
        order by mh.visit_date desc
        limit 10
      ) h
    ), '[]'::json)
  ) into v_result;

  return v_result;
end;
$$;

-- Allow unauthenticated browser calls (anon key)
grant execute on function public.get_patient_by_token(text) to anon;
