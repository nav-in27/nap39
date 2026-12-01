-- Stage 12: Per-user daily LLM rate limiting and usage analytics log

create table if not exists public.llm_usage_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  task text not null,
  provider text not null,
  cache_hit boolean not null default false,
  latency_ms integer not null default 0 check (latency_ms >= 0),
  success boolean not null default true,
  usage_date date not null default current_date,
  created_at timestamptz not null default now()
);

create index if not exists idx_llm_usage_logs_user_date
  on public.llm_usage_logs (user_id, usage_date);

create index if not exists idx_llm_usage_logs_date_provider
  on public.llm_usage_logs (usage_date, provider);

alter table public.llm_usage_logs enable row level security;

create policy "llm_usage_logs_select_own"
  on public.llm_usage_logs for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "llm_usage_logs_insert_own"
  on public.llm_usage_logs for insert
  to authenticated
  with check (user_id = (select auth.uid()));
