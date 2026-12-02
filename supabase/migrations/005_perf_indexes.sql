-- Stage 14: Composite performance indexes matching hot application queries

create index if not exists idx_topics_user_subject_created
  on public.topics (user_id, subject_id, created_at);

create index if not exists idx_topics_user_importance_created
  on public.topics (user_id, importance desc, created_at desc);

create index if not exists idx_units_subject_order_created
  on public.units (subject_id, order_index, created_at);

create index if not exists idx_study_sessions_user_status_date
  on public.study_sessions (user_id, status, planned_date);

create index if not exists idx_revisions_user_topic_done
  on public.revisions (user_id, topic_id, done);

create index if not exists idx_revisions_user_due_stage
  on public.revisions (user_id, due_date, stage);

create index if not exists idx_flashcards_topic_created
  on public.flashcards (topic_id, created_at);

create index if not exists idx_quizzes_user_topic_created
  on public.quizzes (user_id, topic_id, created_at desc);

create index if not exists idx_quiz_questions_quiz_created
  on public.quiz_questions (quiz_id, created_at);

create index if not exists idx_quiz_attempts_user_quiz_created
  on public.quiz_attempts (user_id, quiz_id, created_at desc);

create index if not exists idx_pyq_papers_user_subject_year
  on public.pyq_papers (user_id, subject_id, year desc, created_at desc);

create index if not exists idx_pyq_questions_subject_created
  on public.pyq_questions (subject_id, created_at);

create index if not exists idx_study_plan_shares_user_active
  on public.study_plan_shares (user_id, created_at desc)
  where revoked_at is null;
