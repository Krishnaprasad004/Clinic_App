-- Creates demo Front Desk and Doctor auth accounts for testing.
-- Run in Supabase SQL Editor (once).
--
-- Accounts created:
--   frontdesk@vigneshclinic.com / Demo@1234  (role: front_desk)
--   doctor@vigneshclinic.com    / Demo@1234  (role: doctor, linked to Dr. Vignesh Kumar)

do $$
declare
  fd_id  uuid := gen_random_uuid();
  doc_id uuid := gen_random_uuid();
begin

  -- ── Front Desk ──────────────────────────────────────────────────────────────
  if not exists (select 1 from auth.users where email = 'frontdesk@vigneshclinic.com') then
    insert into auth.users (
      id, instance_id, aud, role, email,
      encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data,
      is_super_admin, created_at, updated_at
    ) values (
      fd_id, '00000000-0000-0000-0000-000000000000',
      'authenticated', 'authenticated',
      'frontdesk@vigneshclinic.com',
      crypt('Demo@1234', gen_salt('bf')),
      now(), '{"provider":"email","providers":["email"]}', '{}',
      false, now(), now()
    );
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (fd_id, fd_id, 'frontdesk@vigneshclinic.com',
      jsonb_build_object('sub', fd_id::text, 'email', 'frontdesk@vigneshclinic.com'),
      'email', now(), now(), now());
    insert into public.profiles (id, full_name, role, status, email)
    values (fd_id, 'Front Desk Demo', 'front_desk', 'approved', 'frontdesk@vigneshclinic.com');
  end if;

  -- ── Doctor ───────────────────────────────────────────────────────────────────
  if not exists (select 1 from auth.users where email = 'doctor@vigneshclinic.com') then
    insert into auth.users (
      id, instance_id, aud, role, email,
      encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data,
      is_super_admin, created_at, updated_at
    ) values (
      doc_id, '00000000-0000-0000-0000-000000000000',
      'authenticated', 'authenticated',
      'doctor@vigneshclinic.com',
      crypt('Demo@1234', gen_salt('bf')),
      now(), '{"provider":"email","providers":["email"]}', '{}',
      false, now(), now()
    );
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (doc_id, doc_id, 'doctor@vigneshclinic.com',
      jsonb_build_object('sub', doc_id::text, 'email', 'doctor@vigneshclinic.com'),
      'email', now(), now(), now());
    insert into public.profiles (id, full_name, role, status, email)
    values (doc_id, 'Dr. Vignesh Kumar', 'doctor', 'approved', 'doctor@vigneshclinic.com');

  end if;

end $$;
