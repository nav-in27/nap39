-- Stage 11: Revocable read-only share links for study plans

create table if not exists public.study_plan_shares (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  token text not null unique,
  title text not null default 'My Study Plan',
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_study_plan_shares_user_id
  on public.study_plan_shares (user_id);

create index if not exists idx_study_plan_shares_token
  on public.study_plan_shares (token);

alter table public.study_plan_shares enable row level security;

create policy "study_plan_shares_select_own"
  on public.study_plan_shares for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "study_plan_shares_insert_own"
  on public.study_plan_shares for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy "study_plan_shares_update_own"
  on public.study_plan_shares for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "study_plan_shares_delete_own"
  on public.study_plan_shares for delete
  to authenticated
  using (user_id = (select auth.uid()));
