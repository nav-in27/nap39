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
