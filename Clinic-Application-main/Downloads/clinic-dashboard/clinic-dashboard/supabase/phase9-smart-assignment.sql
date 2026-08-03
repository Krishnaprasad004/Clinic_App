-- Phase 9: Smart Doctor Auto-Assignment
-- Run this in the Supabase SQL editor AFTER schema.sql has been applied.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists doctor_schedule_config (
  id                   uuid primary key default gen_random_uuid(),
  doctor_id            uuid not null references doctors (id) on delete cascade,
  day_of_week          integer not null check (day_of_week between 0 and 6),
  start_time           time not null default '09:00',
  end_time             time not null default '18:00',
  slot_duration_minutes integer not null default 30,
  unique (doctor_id, day_of_week)
);

create table if not exists doctor_services (
  id               uuid primary key default gen_random_uuid(),
  doctor_id        uuid not null references doctors (id) on delete cascade,
  service_category text not null check (service_category in ('hair', 'skin', 'cosmetic', 'general')),
  unique (doctor_id, service_category)
);

create table if not exists service_keyword_map (
  id               uuid primary key default gen_random_uuid(),
  keyword          text not null unique,
  service_category text not null
);

create table if not exists doctor_leave (
  id         uuid primary key default gen_random_uuid(),
  doctor_id  uuid not null references doctors (id) on delete cascade,
  leave_date date not null,
  reason     text,
  unique (doctor_id, leave_date)
);

-- ---------------------------------------------------------------------------
-- Seed service_keyword_map
-- ---------------------------------------------------------------------------

insert into service_keyword_map (keyword, service_category) values
  -- hair
  ('hair loss',       'hair'),
  ('hair fall',       'hair'),
  ('hair thinning',   'hair'),
  ('baldness',        'hair'),
  ('prp',             'hair'),
  ('prp hair',        'hair'),
  ('hair transplant', 'hair'),
  ('transplant',      'hair'),
  ('dandruff',        'hair'),
  ('scalp',           'hair'),
  ('alopecia',        'hair'),
  ('trichology',      'hair'),
  -- skin
  ('acne',              'skin'),
  ('pimples',           'skin'),
  ('skin allergy',      'skin'),
  ('rash',              'skin'),
  ('eczema',            'skin'),
  ('psoriasis',         'skin'),
  ('melasma',           'skin'),
  ('pigmentation',      'skin'),
  ('dark spots',        'skin'),
  ('skin whitening',    'skin'),
  ('vitiligo',          'skin'),
  ('dermatology',       'skin'),
  ('skin consultation', 'skin'),
  -- cosmetic
  ('laser',              'cosmetic'),
  ('laser hair removal', 'cosmetic'),
  ('botox',              'cosmetic'),
  ('filler',             'cosmetic'),
  ('skin peel',          'cosmetic'),
  ('chemical peel',      'cosmetic'),
  ('anti aging',         'cosmetic'),
  ('wrinkles',           'cosmetic'),
  ('lip filler',         'cosmetic'),
  -- general
  ('consultation', 'general'),
  ('checkup',      'general'),
  ('general',      'general'),
  ('review',       'general'),
  ('follow up',    'general'),
  ('follow-up',    'general')
on conflict (keyword) do nothing;

-- ---------------------------------------------------------------------------
-- Seed doctor_schedule_config (Mon–Sat for all 4 doctors, Sun off)
-- ---------------------------------------------------------------------------

insert into doctor_schedule_config (doctor_id, day_of_week, start_time, end_time, slot_duration_minutes)
select d.id, day, '09:00'::time, '18:00'::time, 30
from doctors d, generate_series(0, 5) as day   -- 0=Mon, 5=Sat
on conflict (doctor_id, day_of_week) do nothing;

-- ---------------------------------------------------------------------------
-- Seed doctor_services
-- ---------------------------------------------------------------------------

insert into doctor_services (doctor_id, service_category)
select id, 'hair'    from doctors where name = 'Dr. Vignesh Kumar'
on conflict do nothing;
insert into doctor_services (doctor_id, service_category)
select id, 'general' from doctors where name = 'Dr. Vignesh Kumar'
on conflict do nothing;

insert into doctor_services (doctor_id, service_category)
select id, 'skin'    from doctors where name = 'Dr. Priya Ramesh'
on conflict do nothing;
insert into doctor_services (doctor_id, service_category)
select id, 'general' from doctors where name = 'Dr. Priya Ramesh'
on conflict do nothing;

insert into doctor_services (doctor_id, service_category)
select id, 'hair'    from doctors where name = 'Dr. Arjun Nair'
on conflict do nothing;
insert into doctor_services (doctor_id, service_category)
select id, 'general' from doctors where name = 'Dr. Arjun Nair'
on conflict do nothing;

insert into doctor_services (doctor_id, service_category)
select id, 'skin'     from doctors where name = 'Dr. Deepa Suresh'
on conflict do nothing;
insert into doctor_services (doctor_id, service_category)
select id, 'cosmetic' from doctors where name = 'Dr. Deepa Suresh'
on conflict do nothing;
insert into doctor_services (doctor_id, service_category)
select id, 'general'  from doctors where name = 'Dr. Deepa Suresh'
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table doctor_schedule_config enable row level security;
alter table doctor_services        enable row level security;
alter table service_keyword_map    enable row level security;
alter table doctor_leave           enable row level security;

-- Open SELECT for all (needed for server-side auto-assignment with anon key)
create policy dsc_select_all   on doctor_schedule_config for select using (true);
create policy ds_select_all    on doctor_services        for select using (true);
create policy skm_select_all   on service_keyword_map   for select using (true);
create policy dl_select_all    on doctor_leave           for select using (true);

-- Admin can manage schedules and services
create policy dsc_all_admin on doctor_schedule_config for all
  using (public.current_role() = 'admin') with check (public.current_role() = 'admin');
create policy ds_all_admin  on doctor_services        for all
  using (public.current_role() = 'admin') with check (public.current_role() = 'admin');
create policy skm_all_admin on service_keyword_map    for all
  using (public.current_role() = 'admin') with check (public.current_role() = 'admin');

-- Admin and front_desk can manage leaves
create policy dl_all_staff on doctor_leave for all
  using (public.current_role() in ('admin', 'front_desk'))
  with check (public.current_role() in ('admin', 'front_desk'));

-- Grants
grant select on doctor_schedule_config to anon, authenticated;
grant select on doctor_services        to anon, authenticated;
grant select on service_keyword_map    to anon, authenticated;
grant select on doctor_leave           to anon, authenticated;
grant all    on doctor_schedule_config to authenticated;
grant all    on doctor_services        to authenticated;
grant all    on service_keyword_map    to authenticated;
grant all    on doctor_leave           to authenticated;
