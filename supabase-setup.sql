-- Home Bills: database setup for Supabase.
-- 1. Replace the two example emails below with your own email and your wife's.
-- 2. Paste the whole file into Supabase > SQL Editor > New query, then click Run.

-- Who belongs to the household. Only these emails can see or change bills.
create table if not exists public.household (
  email text primary key
);

insert into public.household (email) values
  ('you@example.com'),
  ('partner@example.com')
on conflict do nothing;

alter table public.household enable row level security;
-- No policies on household: nobody can read or change it from the app.

-- True when the signed-in person's email is in the household list.
create or replace function public.is_household_member()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.household
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

-- The bills themselves.
create table if not exists public.bills (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  amount      numeric(10,2) not null default 0,
  cycle       text not null default 'monthly'
              check (cycle in ('weekly','monthly','bimonthly','quarterly','yearly','once')),
  next_due    date,
  category    text not null default 'other'
              check (category in ('housing','utilities','subscriptions','insurance','phone','other')),
  autopay     boolean not null default false,
  notes       text not null default '',
  last_paid   date,
  example     boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  updated_by  text
);

alter table public.bills enable row level security;

drop policy if exists "household can do everything" on public.bills;
create policy "household can do everything" on public.bills
  for all
  using (public.is_household_member())
  with check (public.is_household_member());

-- Live sync: changes on one phone appear on the other straight away.
do $$
begin
  alter publication supabase_realtime add table public.bills;
exception when duplicate_object then null;
end $$;
