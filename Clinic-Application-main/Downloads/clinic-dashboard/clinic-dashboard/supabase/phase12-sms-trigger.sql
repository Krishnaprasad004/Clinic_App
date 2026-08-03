-- SMS trigger using pg_net (built into Supabase).
-- Fires after every new Confirmed appointment → generates token → sends Fast2SMS.

create or replace function public.handle_appointment_sms()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_patient   record;
  v_doctor    record;
  v_token     text;
  v_message   text;
  v_appt_time text;
begin
  -- Only send SMS for Confirmed appointments
  if NEW.status <> 'Confirmed' then
    return NEW;
  end if;

  -- Get patient details
  select full_name, phone into v_patient
  from public.patients where id = NEW.patient_id;

  -- No phone number = skip
  if v_patient.phone is null or v_patient.phone = '' then
    return NEW;
  end if;

  -- Get doctor name
  select name into v_doctor
  from public.doctors where id = NEW.doctor_id;

  -- Generate token
  v_token := encode(gen_random_bytes(32), 'hex');

  -- Save token to patient_tokens
  insert into public.patient_tokens (token, patient_id)
  values (v_token, NEW.patient_id);

  -- Format appointment time (IST)
  v_appt_time := to_char(
    (NEW.scheduled_at at time zone 'Asia/Kolkata'),
    'DD Mon YYYY, HH12:MI AM'
  );

  -- Build SMS message
  v_message := format(
    'Hi %s! Appt confirmed with %s on %s. Track: http://localhost:3001/track?token=%s',
    split_part(v_patient.full_name, ' ', 1),
    coalesce(v_doctor.name, 'doctor'),
    v_appt_time,
    v_token
  );

  -- Send via Fast2SMS using pg_net
  perform net.http_post(
    url     := 'https://www.fast2sms.com/dev/bulkV2',
    headers := jsonb_build_object(
      'authorization', '7As3xI5ed6MNnr2mWuODHjPTfXBVhoEbL9yFwRc14zJZgCt8ikB9FWZaDt8oLdj2sfCHVixRzEvQU36b',
      'Content-Type',  'application/json'
    ),
    body    := jsonb_build_object(
      'route',    'q',
      'message',  v_message,
      'language', 'english',
      'flash',    0,
      'numbers',  right(regexp_replace(v_patient.phone, '[^0-9]', '', 'g'), 10)
    )::text
  );

  return NEW;
end;
$$;

-- Attach trigger to appointments table
drop trigger if exists appointment_sms on public.appointments;
create trigger appointment_sms
  after insert on public.appointments
  for each row
  execute function public.handle_appointment_sms();
