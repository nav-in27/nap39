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
