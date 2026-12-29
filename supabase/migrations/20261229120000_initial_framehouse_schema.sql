create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  phone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.studios (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  city text not null,
  types text[] not null default '{}',
  about text not null default '',
  currency text not null default 'Rs',
  listed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.packages (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references public.studios(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  price numeric(12,2) not null default 0 check (price >= 0),
  deposit numeric(12,2) not null default 0 check (deposit >= 0 and deposit <= price),
  duration_minutes integer not null default 90 check (duration_minutes > 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.staff (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references public.studios(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  role text not null default '',
  phone text not null default '',
  fee numeric(12,2) not null default 0 check (fee >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references public.studios(id) on delete cascade,
  package_id uuid references public.packages(id) on delete set null,
  staff_id uuid references public.staff(id) on delete set null,
  customer_name text not null check (char_length(customer_name) between 1 and 160),
  customer_phone text not null default '',
  customer_email text not null default '',
  shoot_date date not null,
  start_time time,
  duration_minutes integer not null default 90 check (duration_minutes > 0),
  location text not null default '',
  price numeric(12,2) not null default 0 check (price >= 0),
  stage smallint not null default 0 check (stage between 0 and 5),
  status text not null default 'active' check (status in ('active', 'cancelled')),
  gallery_link text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.inquiries (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references public.studios(id) on delete cascade,
  package_id uuid references public.packages(id) on delete set null,
  customer_name text not null check (char_length(customer_name) between 1 and 160),
  customer_phone text not null default '',
  customer_email text not null default '',
  shoot_date date not null,
  location text not null default '',
  note text not null default '',
  source text not null default 'Framehouse',
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  amount numeric(12,2) not null check (amount > 0),
  paid_on date not null default current_date,
  method text not null default 'bank_transfer' check (method in ('cash', 'bank_transfer', 'card', 'other')),
  note text not null default '',
  created_at timestamptz not null default now()
);

create index studios_listed_city_idx on public.studios (listed, city);
create index packages_studio_active_idx on public.packages (studio_id, active);
create index staff_studio_active_idx on public.staff (studio_id, active);
create index bookings_studio_date_idx on public.bookings (studio_id, shoot_date);
create index inquiries_studio_date_idx on public.inquiries (studio_id, shoot_date);
create index inquiries_studio_status_idx on public.inquiries (studio_id, status);
create index payments_booking_idx on public.payments (booking_id);

alter table public.profiles enable row level security;
alter table public.studios enable row level security;
alter table public.packages enable row level security;
alter table public.staff enable row level security;
alter table public.bookings enable row level security;
alter table public.inquiries enable row level security;
alter table public.payments enable row level security;

create policy "profiles_select_own" on public.profiles for select to authenticated
  using ((select auth.uid()) = id);
create policy "profiles_insert_own" on public.profiles for insert to authenticated
  with check ((select auth.uid()) = id);
create policy "profiles_update_own" on public.profiles for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

create policy "studios_public_listed_read" on public.studios for select to anon, authenticated
  using (listed = true);
create policy "studios_owner_read" on public.studios for select to authenticated
  using ((select auth.uid()) = owner_id);
create policy "studios_owner_insert" on public.studios for insert to authenticated
  with check ((select auth.uid()) = owner_id);
create policy "studios_owner_update" on public.studios for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);
create policy "studios_owner_delete" on public.studios for delete to authenticated
  using ((select auth.uid()) = owner_id);

create policy "packages_public_active_read" on public.packages for select to anon, authenticated
  using (active = true and exists (
    select 1 from public.studios s where s.id = studio_id and s.listed = true
  ));
create policy "packages_owner_all" on public.packages for all to authenticated
  using (exists (
    select 1 from public.studios s where s.id = studio_id and s.owner_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from public.studios s where s.id = studio_id and s.owner_id = (select auth.uid())
  ));

create policy "staff_owner_all" on public.staff for all to authenticated
  using (exists (
    select 1 from public.studios s where s.id = studio_id and s.owner_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from public.studios s where s.id = studio_id and s.owner_id = (select auth.uid())
  ));

create policy "bookings_owner_all" on public.bookings for all to authenticated
  using (exists (
    select 1 from public.studios s where s.id = studio_id and s.owner_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from public.studios s where s.id = studio_id and s.owner_id = (select auth.uid())
  ));

create policy "inquiries_public_create" on public.inquiries for insert to anon, authenticated
  with check (exists (
    select 1 from public.studios s where s.id = studio_id and s.listed = true
  ));
create policy "inquiries_owner_all" on public.inquiries for all to authenticated
  using (exists (
    select 1 from public.studios s where s.id = studio_id and s.owner_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from public.studios s where s.id = studio_id and s.owner_id = (select auth.uid())
  ));

create policy "payments_owner_all" on public.payments for all to authenticated
  using (exists (
    select 1 from public.bookings b
    join public.studios s on s.id = b.studio_id
    where b.id = booking_id and s.owner_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from public.bookings b
    join public.studios s on s.id = b.studio_id
    where b.id = booking_id and s.owner_id = (select auth.uid())
  ));
