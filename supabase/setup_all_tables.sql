-- nap39 Combined Setup Script (001 through 004)
-- Safe to run once in Supabase Dashboard -> SQL Editor

-- nap39 (AI Study Manager) â€” Stage 2 initial schema, indexes, RLS, and storage policies
-- Run in the Supabase SQL Editor or via `supabase db push`.

-- ============================================================================
-- 1. TABLES
-- ============================================================================

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text,
  xp integer not null default 0 check (xp >= 0),
  streak integer not null default 0 check (streak >= 0),
  last_active_date date,
  created_at timestamptz not null default now()
);

create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  exam_date date,
  syllabus_hash text,
  status text not null default 'active',
  created_at timestamptz not null default now()
);

create table if not exists public.units (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects(id) on delete cascade,
  name text not null,
  order_index integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.topics (
  id uuid primary key default gen_random_uuid(),
  unit_id uuid references public.units(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  difficulty integer not null default 3 check (difficulty between 1 and 5),
  importance integer not null default 3 check (importance between 1 and 5),
  confidence integer not null default 0 check (confidence between 0 and 5),
  status text not null default 'pending'
    check (status in ('pending', 'in_progress', 'done', 'revised')),
  estimated_minutes integer not null default 30 check (estimated_minutes > 0),
  created_at timestamptz not null default now()
);

create table if not exists public.study_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  topic_id uuid not null references public.topics(id) on delete cascade,
  planned_date date not null,
  planned_minutes integer not null check (planned_minutes > 0),
  status text not null default 'planned'
    check (status in ('planned', 'done', 'missed', 'rescheduled')),
  created_at timestamptz not null default now()
);

create table if not exists public.revisions (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references public.topics(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  due_date date not null,
  interval_days integer not null check (interval_days >= 1),
  stage integer not null default 0 check (stage >= 0),
  done boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.flashcards (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references public.topics(id) on delete cascade,
  question text not null,
  answer text not null,
  next_review_date date not null default current_date,
  created_at timestamptz not null default now()
);

create table if not exists public.quizzes (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references public.topics(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.quiz_questions (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  question text not null,
  options jsonb not null check (jsonb_typeof(options) = 'array'),
  correct_index integer not null check (correct_index >= 0),
  explanation text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  score integer not null check (score >= 0),
  total integer not null check (total > 0 and score <= total),
  created_at timestamptz not null default now()
);

create table if not exists public.pyq_papers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  file_path text not null,
  year integer check (year is null or (year >= 1900 and year <= 2100)),
  created_at timestamptz not null default now()
);

create table if not exists public.pyq_questions (
  id uuid primary key default gen_random_uuid(),
  paper_id uuid not null references public.pyq_papers(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  text text not null,
  normalized_hash text not null,
  topic_id uuid references public.topics(id) on delete set null,
  marks integer check (marks is null or marks >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.llm_cache (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  response jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists public.achievements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  code text not null,
  unlocked_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (user_id, code)
);

-- ============================================================================
-- 2. INDEXES
-- ============================================================================

create index if not exists idx_subjects_user_id
  on public.subjects (user_id);

create index if not exists idx_subjects_syllabus_hash
  on public.subjects (syllabus_hash);

create index if not exists idx_units_subject_id
  on public.units (subject_id);

create index if not exists idx_topics_unit_id
  on public.topics (unit_id);

create index if not exists idx_topics_subject_id
  on public.topics (subject_id);

create index if not exists idx_topics_user_id
  on public.topics (user_id);

create index if not exists idx_study_sessions_user_id
  on public.study_sessions (user_id);

create index if not exists idx_study_sessions_topic_id
  on public.study_sessions (topic_id);

create index if not exists idx_study_sessions_user_planned_date
  on public.study_sessions (user_id, planned_date);

create index if not exists idx_revisions_topic_id
  on public.revisions (topic_id);

create index if not exists idx_revisions_user_id
  on public.revisions (user_id);

create index if not exists idx_flashcards_topic_id
  on public.flashcards (topic_id);

create index if not exists idx_quizzes_topic_id
  on public.quizzes (topic_id);

create index if not exists idx_quizzes_user_id
  on public.quizzes (user_id);

create index if not exists idx_quiz_questions_quiz_id
  on public.quiz_questions (quiz_id);

create index if not exists idx_quiz_attempts_user_id
  on public.quiz_attempts (user_id);

create index if not exists idx_quiz_attempts_quiz_id
  on public.quiz_attempts (quiz_id);

create index if not exists idx_pyq_papers_user_id
  on public.pyq_papers (user_id);

create index if not exists idx_pyq_papers_subject_id
  on public.pyq_papers (subject_id);

create index if not exists idx_pyq_questions_paper_id
  on public.pyq_questions (paper_id);

create index if not exists idx_pyq_questions_subject_id
  on public.pyq_questions (subject_id);

create index if not exists idx_pyq_questions_topic_id
  on public.pyq_questions (topic_id);

create index if not exists idx_pyq_questions_normalized_hash
  on public.pyq_questions (normalized_hash);

create index if not exists idx_achievements_user_id
  on public.achievements (user_id);

-- ============================================================================
-- 3. ROW LEVEL SECURITY (RLS)
-- ============================================================================

alter table public.profiles enable row level security;
alter table public.subjects enable row level security;
alter table public.units enable row level security;
alter table public.topics enable row level security;
alter table public.study_sessions enable row level security;
alter table public.revisions enable row level security;
alter table public.flashcards enable row level security;
alter table public.quizzes enable row level security;
alter table public.quiz_questions enable row level security;
alter table public.quiz_attempts enable row level security;
alter table public.pyq_papers enable row level security;
alter table public.pyq_questions enable row level security;
alter table public.llm_cache enable row level security;
alter table public.achievements enable row level security;

-- Server-only cache: no client policies and revoke client role grants
revoke all on table public.llm_cache from anon, authenticated;

-- profiles (id = auth.uid())
create policy "profiles_select_own"
  on public.profiles for select
  to authenticated
  using (id = (select auth.uid()));

create policy "profiles_insert_own"
  on public.profiles for insert
  to authenticated
  with check (id = (select auth.uid()));

create policy "profiles_update_own"
  on public.profiles for update
  to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- subjects
create policy "subjects_select_own"
  on public.subjects for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "subjects_insert_own"
  on public.subjects for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy "subjects_update_own"
  on public.subjects for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "subjects_delete_own"
  on public.subjects for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- units (ownership via subjects)
create policy "units_select_own"
  on public.units for select
  to authenticated
  using (
    exists (
      select 1 from public.subjects s
      where s.id = units.subject_id
        and s.user_id = (select auth.uid())
    )
  );

create policy "units_insert_own"
  on public.units for insert
  to authenticated
  with check (
    exists (
      select 1 from public.subjects s
      where s.id = units.subject_id
        and s.user_id = (select auth.uid())
    )
  );

create policy "units_update_own"
  on public.units for update
  to authenticated
  using (
    exists (
      select 1 from public.subjects s
      where s.id = units.subject_id
        and s.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.subjects s
      where s.id = units.subject_id
        and s.user_id = (select auth.uid())
    )
  );

create policy "units_delete_own"
  on public.units for delete
  to authenticated
  using (
    exists (
      select 1 from public.subjects s
      where s.id = units.subject_id
        and s.user_id = (select auth.uid())
    )
  );

-- topics (user_id + subject/unit ownership check)
create policy "topics_select_own"
  on public.topics for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "topics_insert_own"
  on public.topics for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.subjects s
      where s.id = topics.subject_id
        and s.user_id = (select auth.uid())
    )
    and (
      topics.unit_id is null
      or exists (
        select 1 from public.units u
        where u.id = topics.unit_id
          and u.subject_id = topics.subject_id
      )
    )
  );

create policy "topics_update_own"
  on public.topics for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.subjects s
      where s.id = topics.subject_id
        and s.user_id = (select auth.uid())
    )
    and (
      topics.unit_id is null
      or exists (
        select 1 from public.units u
        where u.id = topics.unit_id
          and u.subject_id = topics.subject_id
      )
    )
  );

create policy "topics_delete_own"
  on public.topics for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- study_sessions
create policy "study_sessions_select_own"
  on public.study_sessions for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "study_sessions_insert_own"
  on public.study_sessions for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.topics t
      where t.id = study_sessions.topic_id
        and t.user_id = (select auth.uid())
    )
  );

create policy "study_sessions_update_own"
  on public.study_sessions for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.topics t
      where t.id = study_sessions.topic_id
        and t.user_id = (select auth.uid())
    )
  );

create policy "study_sessions_delete_own"
  on public.study_sessions for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- revisions
create policy "revisions_select_own"
  on public.revisions for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "revisions_insert_own"
  on public.revisions for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.topics t
      where t.id = revisions.topic_id
        and t.user_id = (select auth.uid())
    )
  );

create policy "revisions_update_own"
  on public.revisions for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.topics t
      where t.id = revisions.topic_id
        and t.user_id = (select auth.uid())
    )
  );

create policy "revisions_delete_own"
  on public.revisions for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- flashcards (ownership via topics)
create policy "flashcards_select_own"
  on public.flashcards for select
  to authenticated
  using (
    exists (
      select 1 from public.topics t
      where t.id = flashcards.topic_id
        and t.user_id = (select auth.uid())
    )
  );

create policy "flashcards_insert_own"
  on public.flashcards for insert
  to authenticated
  with check (
    exists (
      select 1 from public.topics t
      where t.id = flashcards.topic_id
        and t.user_id = (select auth.uid())
    )
  );

create policy "flashcards_update_own"
  on public.flashcards for update
  to authenticated
  using (
    exists (
      select 1 from public.topics t
      where t.id = flashcards.topic_id
        and t.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.topics t
      where t.id = flashcards.topic_id
        and t.user_id = (select auth.uid())
    )
  );

create policy "flashcards_delete_own"
  on public.flashcards for delete
  to authenticated
  using (
    exists (
      select 1 from public.topics t
      where t.id = flashcards.topic_id
        and t.user_id = (select auth.uid())
    )
  );

-- quizzes
create policy "quizzes_select_own"
  on public.quizzes for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "quizzes_insert_own"
  on public.quizzes for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.topics t
      where t.id = quizzes.topic_id
        and t.user_id = (select auth.uid())
    )
  );

create policy "quizzes_update_own"
  on public.quizzes for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.topics t
      where t.id = quizzes.topic_id
        and t.user_id = (select auth.uid())
    )
  );

create policy "quizzes_delete_own"
  on public.quizzes for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- quiz_questions (ownership via quizzes)
create policy "quiz_questions_select_own"
  on public.quiz_questions for select
  to authenticated
  using (
    exists (
      select 1 from public.quizzes q
      where q.id = quiz_questions.quiz_id
        and q.user_id = (select auth.uid())
    )
  );

create policy "quiz_questions_insert_own"
  on public.quiz_questions for insert
  to authenticated
  with check (
    exists (
      select 1 from public.quizzes q
      where q.id = quiz_questions.quiz_id
        and q.user_id = (select auth.uid())
    )
  );

create policy "quiz_questions_update_own"
  on public.quiz_questions for update
  to authenticated
  using (
    exists (
      select 1 from public.quizzes q
      where q.id = quiz_questions.quiz_id
        and q.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.quizzes q
      where q.id = quiz_questions.quiz_id
        and q.user_id = (select auth.uid())
    )
  );

create policy "quiz_questions_delete_own"
  on public.quiz_questions for delete
  to authenticated
  using (
    exists (
      select 1 from public.quizzes q
      where q.id = quiz_questions.quiz_id
        and q.user_id = (select auth.uid())
    )
  );

-- quiz_attempts
create policy "quiz_attempts_select_own"
  on public.quiz_attempts for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "quiz_attempts_insert_own"
  on public.quiz_attempts for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.quizzes q
      where q.id = quiz_attempts.quiz_id
        and q.user_id = (select auth.uid())
    )
  );

create policy "quiz_attempts_update_own"
  on public.quiz_attempts for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.quizzes q
      where q.id = quiz_attempts.quiz_id
        and q.user_id = (select auth.uid())
    )
  );

create policy "quiz_attempts_delete_own"
  on public.quiz_attempts for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- pyq_papers
create policy "pyq_papers_select_own"
  on public.pyq_papers for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "pyq_papers_insert_own"
  on public.pyq_papers for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.subjects s
      where s.id = pyq_papers.subject_id
        and s.user_id = (select auth.uid())
    )
  );

create policy "pyq_papers_update_own"
  on public.pyq_papers for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.subjects s
      where s.id = pyq_papers.subject_id
        and s.user_id = (select auth.uid())
    )
  );

create policy "pyq_papers_delete_own"
  on public.pyq_papers for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- pyq_questions (ownership via pyq_papers + subjects + optional topic)
create policy "pyq_questions_select_own"
  on public.pyq_questions for select
  to authenticated
  using (
    exists (
      select 1 from public.pyq_papers p
      where p.id = pyq_questions.paper_id
        and p.user_id = (select auth.uid())
    )
  );

create policy "pyq_questions_insert_own"
  on public.pyq_questions for insert
  to authenticated
  with check (
    exists (
      select 1 from public.pyq_papers p
      where p.id = pyq_questions.paper_id
        and p.user_id = (select auth.uid())
        and p.subject_id = pyq_questions.subject_id
    )
    and (
      pyq_questions.topic_id is null
      or exists (
        select 1 from public.topics t
        where t.id = pyq_questions.topic_id
          and t.user_id = (select auth.uid())
          and t.subject_id = pyq_questions.subject_id
      )
    )
  );

create policy "pyq_questions_update_own"
  on public.pyq_questions for update
  to authenticated
  using (
    exists (
      select 1 from public.pyq_papers p
      where p.id = pyq_questions.paper_id
        and p.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.pyq_papers p
      where p.id = pyq_questions.paper_id
        and p.user_id = (select auth.uid())
        and p.subject_id = pyq_questions.subject_id
    )
    and (
      pyq_questions.topic_id is null
      or exists (
        select 1 from public.topics t
        where t.id = pyq_questions.topic_id
          and t.user_id = (select auth.uid())
          and t.subject_id = pyq_questions.subject_id
      )
    )
  );

create policy "pyq_questions_delete_own"
  on public.pyq_questions for delete
  to authenticated
  using (
    exists (
      select 1 from public.pyq_papers p
      where p.id = pyq_questions.paper_id
        and p.user_id = (select auth.uid())
    )
  );

-- achievements
create policy "achievements_select_own"
  on public.achievements for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "achievements_insert_own"
  on public.achievements for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy "achievements_update_own"
  on public.achievements for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "achievements_delete_own"
  on public.achievements for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- ============================================================================
-- 4. STORAGE BUCKET ("uploads" â€” private, per-user folder: <user_id>/...)
-- ============================================================================

insert into storage.buckets (id, name, public)
values ('uploads', 'uploads', false)
on conflict (id) do update
  set name = excluded.name,
      public = false;

create policy "uploads_select_own"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'uploads'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "uploads_insert_own"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'uploads'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "uploads_update_own"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'uploads'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'uploads'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "uploads_delete_own"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'uploads'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );


-- Stage 10: Enable pg_trgm for PYQ near-duplicate similarity matching

create extension if not exists pg_trgm;

create index if not exists idx_pyq_questions_lower_text_trgm
  on public.pyq_questions
  using gin (lower(text) gin_trgm_ops);

-- Uses security invoker so existing RLS on pyq_questions/pyq_papers still restricts
-- rows to the authenticated user.
create or replace function public.find_similar_pyq_pairs(
  p_subject_id uuid,
  p_threshold double precision default 0.5
)
returns table (
  q1_id uuid,
  q2_id uuid,
  similarity double precision
)
language sql
stable
security invoker
set search_path = public
as $$
  select
    q1.id as q1_id,
    q2.id as q2_id,
    similarity(
      trim(regexp_replace(lower(q1.text), '[^a-z\s]+', ' ', 'g')),
      trim(regexp_replace(lower(q2.text), '[^a-z\s]+', ' ', 'g'))
    )::double precision as similarity
  from public.pyq_questions q1
  join public.pyq_questions q2
    on q1.subject_id = q2.subject_id
   and q1.id < q2.id
  where q1.subject_id = p_subject_id
    and q1.normalized_hash <> q2.normalized_hash
    and similarity(
      trim(regexp_replace(lower(q1.text), '[^a-z\s]+', ' ', 'g')),
      trim(regexp_replace(lower(q2.text), '[^a-z\s]+', ' ', 'g'))
    ) >= greatest(0.1, least(0.99, p_threshold))
  order by similarity desc
  limit 200;
$$;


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



-- Stage 15: Additional composite indexes eliminating history, session-per-topic, and PYQ classification scans

create index if not exists idx_study_sessions_user_topic
  on public.study_sessions (user_id, topic_id);

create index if not exists idx_study_sessions_user_created
  on public.study_sessions (user_id, created_at desc);

create index if not exists idx_revisions_user_created
  on public.revisions (user_id, created_at desc);

create index if not exists idx_achievements_user_unlocked
  on public.achievements (user_id, unlocked_at desc);

create index if not exists idx_pyq_questions_subject_topic
  on public.pyq_questions (subject_id, topic_id);

create index if not exists idx_llm_usage_logs_user_created
  on public.llm_usage_logs (user_id, created_at desc);
