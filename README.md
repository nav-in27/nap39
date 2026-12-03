# nap39 — AI Study Manager

College exam preparation workspace built on Next.js (App Router, TypeScript), Tailwind CSS, shadcn/ui, Supabase (Postgres, Auth, Storage), and free-tier LLM fallbacks (Groq, Google Gemini, OpenRouter).

## Architecture Overview

- **AI-Only Extraction & Content**: LLMs are called solely for syllabus structure extraction, short notes/flashcards, 5-MCQ quizzes, fallback PYQ splitting, and batched PYQ topic classification (`callLLM` with strict Zod validation + SHA-256 `llm_cache`).
- **Deterministic Core Engine**: Scheduling, Full-Day Timetable placement, missed-session recalculation, `+1/+3/+7/+14` spaced repetition, quiz confidence updates, XP, local-date streaks, and table-driven achievements are pure unit-tested TypeScript.
- **Per-User Isolation**: Every Supabase table enforces Row Level Security (`user_id = auth.uid()`), Storage isolates uploads to `<user_id>/...`, and live LLM calls are metered to `30` requests/user/day.

---

## Environment Variables Checklist

Copy `.env.example` to `.env.local` (for local runs) and configure the exact same keys in **Vercel Project Settings → Environment Variables**.

### Client & Server Public Config (`NEXT_PUBLIC_*`)
- `NEXT_PUBLIC_SUPABASE_URL` — Supabase Project URL (`https://<project>.supabase.co`)
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` — Supabase anonymous/public key (protected by RLS)

### Server-Only Secrets (NEVER prefix with `NEXT_PUBLIC_`)
- `SUPABASE_SERVICE_ROLE_KEY` — Server-only service role key (used strictly by `public.llm_cache` server writes and public read-only `/share/[token]` snapshots)
- `LLM_PROVIDER_ORDER` — Comma-separated fallback list, e.g. `groq,gemini,openrouter`
- `GROQ_API_KEY` & `GROQ_MODEL` (e.g. `llama-3.3-70b-versatile`)
- `GEMINI_API_KEY` & `GEMINI_MODEL` (e.g. `gemini-2.5-flash`)
- `OPENROUTER_API_KEY` & `OPENROUTER_MODEL` (any current free model ID from openrouter.ai/models)

---

## Local Development & Database Migrations

1. Install packages:
   ```bash
   npm install
   ```

2. Copy environment template and fill credentials:
   ```bash
   cp .env.example .env.local
   ```

3. Run all SQL migrations **in order** inside your **Supabase Dashboard → SQL Editor**:
   1. `supabase/migrations/001_init.sql` — All core tables, RLS policies, indexes, and private `uploads` storage bucket.
   2. `supabase/migrations/002_pyq_trgm.sql` — Enables Postgres `pg_trgm`, adds GIN trigram index on `pyq_questions`, and creates `find_similar_pyq_pairs`.
   3. `supabase/migrations/003_share_links.sql` — Creates `public.study_plan_shares` for revocable read-only study plan sharing.
   4. `supabase/migrations/004_llm_rate_limit_and_usage.sql` — Creates `public.llm_usage_logs` for 30/day per-user rate limiting and daily usage logs.

4. Enable Email/Password and Google OAuth in **Supabase Dashboard → Authentication → Providers**.

5. Verify tests, types, lint, and dev server:
   ```bash
   npm test
   npx tsc --noEmit
   npm run lint
   npm run dev
   ```

---

## Free-Tier Keepalive Cron (Prevents Supabase Auto-Pause)

Free-tier Supabase projects pause after 7 days of zero database traffic. A public lightweight keepalive endpoint + GitHub Actions cron solves this automatically:

- **Endpoint**: `GET /api/keepalive` (executes `select id from public.subjects limit 1` via Postgres and returns `{ ok: true, database: "reachable", checkedAt }`).
- **GitHub Actions Workflow**: `.github/workflows/keepalive.yml` runs on cron `0 6 */3 * *` (every 3 days at 06:00 UTC).
- **One-Time Setup**:
  1. In GitHub repository **Settings → Secrets and variables → Actions → Variables**, add variable `APP_URL` set to your deployed Vercel URL (e.g., `https://nap39-study-manager.vercel.app`, no trailing slash).
  2. Trigger **Actions → Keep Supabase Free Tier Awake → Run workflow** once to confirm HTTP 200 `{ "ok": true }`.

---

## Vercel Free-Tier Deployment Steps

1. Push your repository to GitHub (verify `.env.local` is ignored and NOT committed).
2. Import the repository at [vercel.com/new](https://vercel.com/new) (Framework Preset: **Next.js**).
3. Add every variable from the **Environment Variables Checklist** above into Vercel (**Production** and **Preview** scopes).
4. Click **Deploy**.
5. Copy your assigned Vercel URL (`https://<your-app>.vercel.app`) and update Supabase:
   - **Supabase → Authentication → URL Configuration → Site URL**: set to `https://<your-app>.vercel.app`.
   - **Redirect URLs**: add `https://<your-app>.vercel.app/auth/callback` (keep `http://localhost:3000/auth/callback` for local dev).
6. Smoke-check deployed endpoints:
   - `https://<your-app>.vercel.app/api/health` → `{"ok":true}`
   - `https://<your-app>.vercel.app/api/keepalive` → `{"ok":true,"database":"reachable",...}`
   - `https://<your-app>.vercel.app/api/dev/llm-test` → `404` (`Not found` in production)
7. Configure the `APP_URL` variable in GitHub Actions so `.github/workflows/keepalive.yml` keeps Supabase awake every 3 days.

---

## Manual End-to-End QA Checklist

Run through each check on the deployed Vercel URL before inviting friends (~10 free-tier users):

### 1. Auth, Guardrails & Error Boundaries
- [ ] Unauthenticated visit to `/`, `/schedule`, `/analytics`, `/rewards` redirects (`307`) to `/login`.
- [ ] Sign up with Email/Password on `/signup`; confirm `profiles` row is created (`xp=0`, `streak=0`).
- [ ] Navigate to a nonexistent URL (e.g., `/does-not-exist`) and verify the branded **404** page renders cleanly with Dashboard link.
- [ ] Inspect browser DevTools Network/Sources bundle to confirm `SUPABASE_SERVICE_ROLE_KEY`, `GROQ_API_KEY`, `GEMINI_API_KEY`, and `OPENROUTER_API_KEY` never appear client-side.

### 2. Syllabus Upload & Validation
- [ ] Open `/upload`, select/create a subject, upload a real text-based `.pdf` or `.docx` syllabus (`< 10 MB`).
- [ ] Confirm invalid binary file renamed to `.pdf` or scanned image-only PDF is rejected with a clear message (`valid PDF signature` / `no extractable text layer`).
- [ ] Verify chunked extraction progress updates smoothly, review/edit topics cleanly, and save to Postgres.
- [ ] Re-upload the same file and verify hash reuse runs with zero LLM calls.

### 3. Plan Generation & Full-Day Timetable
- [ ] Open `/schedule`, expand **Configure Constraints**, set daily study hours, blocked day, college classes, meals, and commitments.
- [ ] Click **Generate & Save Plan**; confirm blocks appear in Weekly Cards, Full-Day Matrix, and Selected Day Study Blocks, with all sessions `<= 90m`, interleaved across subjects, and persisting across refresh.

### 4. Done, Missed, Skip & Automatic Recalculation
- [ ] Click **Done** on a session: verify topic status advances, header XP & streak increment, and an achievement toast (`First Focus Block`) triggers.
- [ ] Click **Missed** or **Skip** on a session: confirm remaining horizon recalculates (rather than shifting tasks past exams) and opens the summary banner explaining compressed/dropped low-priority topics.

### 5. Spaced Repetition, Notes, Flashcards & 5-MCQ Quiz
- [ ] Mark a topic **Done** (`Dashboard`, `/subjects/[id]`, or `/study/[topicId]`); verify `+1, +3, +7, +14` day entries appear in `/study/[topicId]`.
- [ ] Adjust one revision row's `due_date` to today in Supabase and verify it appears under **Revision Due Today** on `/`.
- [ ] Open `/study/[topicId]`, generate **Short Notes & Flashcards**, refresh the page (verify zero LLM calls on reload), then click **Regenerate** and confirm the modal before replacing.
- [ ] Switch to **5-Question MCQ Quiz**, generate once, submit answers scoring `< 60%` (`<= 2/5`), confirm explanations display, confidence drops, the topic appears under **Weak Topics — Study Again**, and retaking reuses the same 5 questions.

### 6. PYQ Upload & Cross-Year Analysis
- [ ] Open `/analytics`, verify the **Daily AI Usage & Rate Limit Monitor** shows your live usage out of `30/day`, cache hit %, and provider log.
- [ ] Upload **2 previous-year papers** (`.pdf` or `.docx`) for the same subject containing repeated and slightly reworded questions.
- [ ] Verify exact (`SHA-256`) and near-duplicate (`pg_trgm`) groups appear, adjust the similarity threshold slider, inspect Marks Distribution, and click **Apply Importance Updates** to see topic priorities update.

### 7. XP, Streaks, Progress Charts & Read-Only Sharing
- [ ] Visit `/rewards`; verify XP rules, level bar, daily Recharts bar chart, weekly Recharts area chart, per-subject syllabus completion `%`, clickable confidence heatmap, and Earned/Locked achievements render cleanly.
- [ ] On `/schedule`, click **Share Plan → Generate Read-Only Share Link**, open `/share/<token>` in an incognito window to verify public read-only view, then click **Revoke Link** and reload `/share/<token>` to confirm access is immediately blocked.

### 8. Two Users Simultaneously (RLS & Quota Isolation)
- [ ] Log in as **User A** in Chrome and **User B** in an incognito window simultaneously.
- [ ] Verify User B sees **none** of User A's subjects, topics, study sessions, flashcards, quizzes, PYQ papers, or share links (`404`/empty via API and UI).
- [ ] Verify triggering LLM actions under User A updates only User A's `30/day` quota in `/analytics` (`User B` retains `30/30` remaining).
