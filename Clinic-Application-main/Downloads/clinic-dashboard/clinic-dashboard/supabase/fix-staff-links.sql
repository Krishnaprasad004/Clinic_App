-- Fix 1: Link doctor@vigneshclinic.com profile to Dr. Vignesh Kumar doctor record.
-- Without this, current_doctor_id() returns NULL and the doctor sees no appointments.
update public.profiles
set doctor_id = (select id from public.doctors where name = 'Dr. Vignesh Kumar' limit 1)
where email = 'doctor@vigneshclinic.com';

-- Verify
select p.email, p.role, p.status, p.doctor_id, d.name as doctor_name
from public.profiles p
left join public.doctors d on d.id = p.doctor_id
where p.email in ('admin@vigneshclinic.com', 'frontdesk@vigneshclinic.com', 'doctor@vigneshclinic.com');
