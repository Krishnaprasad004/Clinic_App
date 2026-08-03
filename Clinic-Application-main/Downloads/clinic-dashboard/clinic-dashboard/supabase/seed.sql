-- Vignesh Hair & Skin Clinic — seed data
-- Run this AFTER schema.sql in the Supabase SQL editor.
--
-- What this does:
--   1. Creates an admin auth user (admin@vigneshclinic.com)
--      BEFORE RUNNING: replace CHANGE_ME_PASSWORD below with your chosen password
--   2. Inserts the admin's profile row with role=admin, status=approved
--   3. Seeds 4 doctors
--   4. Seeds sample patients, appointments, medical history, and leads
--
-- You can re-run this safely — it uses INSERT ... ON CONFLICT DO NOTHING
-- everywhere so duplicates are silently skipped.

-- ---------------------------------------------------------------------------
-- 1. Admin auth user + profile
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  admin_id uuid := gen_random_uuid();
BEGIN
  -- Only create if the email doesn't exist yet
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE email = 'admin@vigneshclinic.com') THEN

    INSERT INTO auth.users (
      id, instance_id, aud, role, email,
      encrypted_password, email_confirmed_at,
      created_at, updated_at,
      raw_app_meta_data, raw_user_meta_data,
      is_super_admin
    ) VALUES (
      admin_id,
      '00000000-0000-0000-0000-000000000000',
      'authenticated', 'authenticated',
      'admin@vigneshclinic.com',
      crypt('CHANGE_ME_PASSWORD', gen_salt('bf')),
      now(), now(), now(),
      jsonb_build_object('provider', 'email', 'providers', array['email']),
      jsonb_build_object('full_name', 'Clinic Admin'),
      false
    );

    -- Identity row is required for email+password sign-in
    INSERT INTO auth.identities (
      id, user_id, identity_data, provider,
      last_sign_in_at, created_at, updated_at, provider_id
    ) VALUES (
      admin_id,
      admin_id,
      jsonb_build_object('sub', admin_id::text, 'email', 'admin@vigneshclinic.com'),
      'email',
      now(), now(), now(),
      'admin@vigneshclinic.com'
    );

    INSERT INTO public.profiles (id, full_name, role, status, email)
    VALUES (admin_id, 'Clinic Admin', 'admin', 'approved', 'admin@vigneshclinic.com')
    ON CONFLICT (id) DO NOTHING;

  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 2. Doctors
-- ---------------------------------------------------------------------------

INSERT INTO doctors (name, specialty, status, color, initials, next_free_at) VALUES
  ('Dr. Vignesh Kumar',    'Hair Transplant & Restoration',  'Available',  '#4f46e5', 'VK', now() + interval '30 minutes'),
  ('Dr. Priya Ramesh',     'Dermatology & Skin Care',        'Available',  '#0f9d6b', 'PR', now() + interval '1 hour'),
  ('Dr. Arjun Nair',       'Trichology - Hair Disorders',    'In consult', '#d68b00', 'AN', now() + interval '2 hours'),
  ('Dr. Deepa Suresh',     'Cosmetic Dermatology',           'Available',  '#e23b54', 'DS', now() + interval '45 minutes')
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------------------
-- 3. Sample patients
-- ---------------------------------------------------------------------------

INSERT INTO patients (id, full_name, age, phone, tag, initials) VALUES
  ('a1000000-0000-0000-0000-000000000001', 'Ramesh Babu',       34, '9876543210', 'Hair', 'RB'),
  ('a1000000-0000-0000-0000-000000000002', 'Meena Krishnan',    28, '9876543211', 'Skin', 'MK'),
  ('a1000000-0000-0000-0000-000000000003', 'Suresh Patel',      42, '9876543212', 'Hair', 'SP'),
  ('a1000000-0000-0000-0000-000000000004', 'Anitha Selvam',     31, '9876543213', 'Skin', 'AS')
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 4. Sample appointments (using doctor names matched to IDs via sub-select)
-- ---------------------------------------------------------------------------

INSERT INTO appointments (patient_id, doctor_id, scheduled_at, service, status, reason)
SELECT
  'a1000000-0000-0000-0000-000000000001',
  d.id,
  now() + interval '1 day 10 hours',
  'Hair Loss Consultation',
  'Confirmed',
  'Experiencing hair thinning for 6 months'
FROM doctors d WHERE d.name = 'Dr. Vignesh Kumar'
ON CONFLICT DO NOTHING;

INSERT INTO appointments (patient_id, doctor_id, scheduled_at, service, status, reason)
SELECT
  'a1000000-0000-0000-0000-000000000002',
  d.id,
  now() + interval '2 days 11 hours',
  'Acne Treatment',
  'Booked by AI',
  'Persistent acne on forehead and cheeks'
FROM doctors d WHERE d.name = 'Dr. Priya Ramesh'
ON CONFLICT DO NOTHING;

INSERT INTO appointments (patient_id, doctor_id, scheduled_at, service, status, reason)
SELECT
  'a1000000-0000-0000-0000-000000000003',
  d.id,
  now() + interval '3 days 14 hours',
  'PRP Hair Treatment',
  'Pending',
  'Interested in PRP therapy'
FROM doctors d WHERE d.name = 'Dr. Arjun Nair'
ON CONFLICT DO NOTHING;

INSERT INTO appointments (patient_id, doctor_id, scheduled_at, service, status, reason)
SELECT
  'a1000000-0000-0000-0000-000000000004',
  d.id,
  now() + interval '4 days 15 hours',
  'Skin Brightening Consultation',
  'Confirmed',
  'Pigmentation and uneven skin tone'
FROM doctors d WHERE d.name = 'Dr. Deepa Suresh'
ON CONFLICT DO NOTHING;

-- past appointment
INSERT INTO appointments (patient_id, doctor_id, scheduled_at, service, status, reason)
SELECT
  'a1000000-0000-0000-0000-000000000001',
  d.id,
  now() - interval '7 days',
  'Initial Hair Assessment',
  'Confirmed',
  'First visit - comprehensive assessment'
FROM doctors d WHERE d.name = 'Dr. Vignesh Kumar'
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------------------
-- 5. Medical history
-- ---------------------------------------------------------------------------

INSERT INTO medical_history (patient_id, doctor_id, visit_date, diagnosis, source, medications)
SELECT
  'a1000000-0000-0000-0000-000000000001',
  d.id,
  now() - interval '7 days',
  'Androgenetic Alopecia (Grade III)',
  'Clinic visit',
  ARRAY['Minoxidil 5% solution - apply twice daily', 'Finasteride 1mg - once daily at night', 'Biotin 10,000 mcg - once daily with breakfast']
FROM doctors d WHERE d.name = 'Dr. Vignesh Kumar'
ON CONFLICT DO NOTHING;

INSERT INTO medical_history (patient_id, doctor_id, visit_date, diagnosis, source, medications)
SELECT
  'a1000000-0000-0000-0000-000000000002',
  d.id,
  now() - interval '14 days',
  'Moderate Acne Vulgaris',
  'Clinic visit',
  ARRAY['Clindamycin 1% gel - apply at night', 'Salicylic acid face wash - twice daily', 'Doxycycline 100mg - once daily for 6 weeks']
FROM doctors d WHERE d.name = 'Dr. Priya Ramesh'
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------------------
-- 6. Leads
-- ---------------------------------------------------------------------------

INSERT INTO leads (full_name, initials, source, interest, status, phone, last_contact_at, next_action) VALUES
  ('Karthik Raj',      'KR', 'instagram', 'Hair Transplant',          'new',       '9812340001', now() - interval '1 hour',    'Send treatment brochure'),
  ('Divya Menon',      'DM', 'facebook',  'Skin Whitening Treatment', 'contacted', '9812340002', now() - interval '3 hours',   'Schedule consultation call'),
  ('Sanjay Iyer',      'SI', 'google',    'PRP Hair Treatment',       'followup',  '9812340003', now() - interval '1 day',     'Follow up on missed call'),
  ('Lakshmi Pillai',   'LP', 'whatsapp',  'Acne Scar Removal',        'converted', '9812340004', now() - interval '2 days',    NULL),
  ('Arun Chandran',    'AC', 'youtube',   'Hair Loss Solution',        'new',       '9812340005', now() - interval '2 hours',   'Send before/after photos'),
  ('Preethi Nambiar',  'PN', 'instagram', 'Chemical Peel',            'contacted', '9812340006', now() - interval '5 hours',   'Share pricing details')
ON CONFLICT DO NOTHING;
