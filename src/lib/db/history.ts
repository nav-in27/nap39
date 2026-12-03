import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./types";
import type { HistoryData, HistoryGroup, HistoryRecord, KpiMetric } from "@/lib/mock";
import { addDaysIso, formatUtcDateIso } from "@/lib/scheduler";

function shortCode(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9\s]/g, " ").trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return words
      .slice(0, 3)
      .map((w) => w[0]?.toUpperCase() ?? "")
      .join("");
  }
  return (cleaned.slice(0, 4) || "SUBJ").toUpperCase();
}

function formatShortTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toISOString().slice(11, 16) + " UTC";
}

function classifyGroup(
  dateIso: string,
  todayDate: string,
  yesterdayDate: string
): "today" | "yesterday" | "earlier" {
  if (dateIso >= todayDate) return "today";
  if (dateIso === yesterdayDate) return "yesterday";
  return "earlier";
}

export function createEmptyHistoryData(todayDate: string): HistoryData {
  return {
    eyebrow: "SUPABASE STUDY AUDIT TRAIL",
    title: "Activity & Study History",
    subtitle:
      "Verified timeline of completed sessions, spaced revisions, quiz attempts, PYQ uploads, and unlocked achievements.",
    semesterOptions: ["All Recorded Activity"],
    kpis: [
      {
        id: "sessions-done",
        label: "Sessions Completed",
        value: "0",
        unit: "blocks",
        helper: "Study sessions done",
        icon: "check",
      },
      {
        id: "revisions-done",
        label: "Revisions Logged",
        value: "0",
        unit: "reviews",
        helper: "Spaced repetition checks",
        icon: "clock",
      },
      {
        id: "quiz-attempts",
        label: "Quiz Attempts",
        value: "0",
        unit: "quizzes",
        helper: "Scored recall checks",
        icon: "brain",
      },
      {
        id: "achievements-count",
        label: "Badges & Uploads",
        value: "0",
        unit: "events",
        helper: "PYQs & milestones",
        icon: "award",
      },
    ],
    subjectFilters: [],
    groups: [
      {
        id: "today",
        label: "Today",
        dateLabel: todayDate,
        summaryPill: "0 events",
      },
      {
        id: "yesterday",
        label: "Yesterday",
        dateLabel: addDaysIso(todayDate, -1),
        summaryPill: "0 events",
      },
      {
        id: "earlier",
        label: "Earlier Activity",
        dateLabel: "Archive",
        summaryPill: "0 events",
      },
    ],
    records: [],
    totalArchiveCount: 0,
  };
}

export async function getUserHistoryData(
  supabase: SupabaseClient<Database>,
  userId: string,
  todayDate: string
): Promise<HistoryData> {
  const yesterdayDate = addDaysIso(todayDate, -1);

  const [
    subjectsRes,
    topicsRes,
    sessionsRes,
    revisionsRes,
    quizzesRes,
    attemptsRes,
    papersRes,
    achievementsRes,
  ] = await Promise.all([
    supabase
      .from("subjects")
      .select("id, name, exam_date, created_at")
      .eq("user_id", userId),
    supabase
      .from("topics")
      .select("id, subject_id, name, status")
      .eq("user_id", userId),
    supabase
      .from("study_sessions")
      .select("id, topic_id, planned_date, planned_minutes, status, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("revisions")
      .select("id, topic_id, due_date, interval_days, stage, done, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("quizzes")
      .select("id, topic_id")
      .eq("user_id", userId),
    supabase
      .from("quiz_attempts")
      .select("id, quiz_id, score, total, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(60),
    supabase
      .from("pyq_papers")
      .select("id, subject_id, file_path, year, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(40),
    supabase
      .from("achievements")
      .select("id, code, unlocked_at")
      .eq("user_id", userId)
      .order("unlocked_at", { ascending: false })
      .limit(40),
  ]);

  const errors = [
    subjectsRes.error,
    topicsRes.error,
    sessionsRes.error,
    revisionsRes.error,
    quizzesRes.error,
    attemptsRes.error,
    papersRes.error,
    achievementsRes.error,
  ].filter(Boolean);

  if (errors.length > 0) {
    throw new Error(errors[0]?.message ?? "Failed to load activity history.");
  }

  const subjects = subjectsRes.data ?? [];
  const topics = topicsRes.data ?? [];
  const sessions = sessionsRes.data ?? [];
  const revisions = revisionsRes.data ?? [];
  const quizzes = quizzesRes.data ?? [];
  const attempts = attemptsRes.data ?? [];
  const papers = papersRes.data ?? [];
  const achievements = achievementsRes.data ?? [];

  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  const topicMap = new Map(topics.map((t) => [t.id, t]));
  const quizTopicMap = new Map(quizzes.map((q) => [q.id, q.topic_id]));

  const recordsWithTs: Array<{ ts: string; record: HistoryRecord }> = [];

  for (const session of sessions) {
    const topic = topicMap.get(session.topic_id);
    const subject = topic ? subjectMap.get(topic.subject_id) : undefined;
    const code = subject ? shortCode(subject.name) : "GEN";
    const eventDate =
      session.status === "planned"
        ? session.planned_date
        : formatUtcDateIso(new Date(session.created_at));

    const statusTone =
      session.status === "done"
        ? "sage"
        : session.status === "missed"
          ? "crimson"
          : session.status === "rescheduled"
            ? "amber"
            : "neutral";

    recordsWithTs.push({
      ts: session.created_at,
      record: {
        id: `session-${session.id}`,
        logId: `SES-${session.id.slice(0, 6).toUpperCase()}`,
        groupId: classifyGroup(eventDate, todayDate, yesterdayDate),
        subjectCode: code,
        type: session.status === "rescheduled" ? "Reschedule" : "Session",
        typeLabel:
          session.status === "done"
            ? "Session Done"
            : session.status === "missed"
              ? "Session Missed"
              : session.status === "rescheduled"
                ? "Rescheduled"
                : "Planned Block",
        time: formatShortTime(session.created_at),
        completedDateTime: `${session.planned_date} · ${formatShortTime(session.created_at)}`,
        title: topic?.name ?? "Scheduled Study Session",
        description: `${subject?.name ?? "Course"} · ${session.planned_minutes} min study block (${session.status}).`,
        rightTag: `${session.planned_minutes}m`,
        rightTagTone: statusTone,
        unitLabel: subject?.name ?? "Study Plan",
        duration: `${session.planned_minutes} min`,
        durationSub: `Planned ${session.planned_date}`,
        cognitiveScore: session.status.toUpperCase(),
        cognitiveSub: `Topic: ${topic?.status ?? "pending"}`,
        verification: "Supabase RLS",
        verificationSub: "Authenticated user row",
        totalYield: session.status === "done" ? "+XP" : "0 XP",
        yieldSub: "Study progression",
        aiAuditNote:
          session.status === "done"
            ? "Completed block synced to XP and spaced revision intervals."
            : session.status === "missed"
              ? "Marked missed — remaining schedule recalculated."
              : "Scheduled in your Supabase study timetable.",
      },
    });
  }

  for (const rev of revisions) {
    if (!rev.done) continue;
    const topic = topicMap.get(rev.topic_id);
    const subject = topic ? subjectMap.get(topic.subject_id) : undefined;
    const code = subject ? shortCode(subject.name) : "REV";
    const eventDate = formatUtcDateIso(new Date(rev.created_at));

    recordsWithTs.push({
      ts: rev.created_at,
      record: {
        id: `rev-${rev.id}`,
        logId: `REV-${rev.id.slice(0, 6).toUpperCase()}`,
        groupId: classifyGroup(eventDate, todayDate, yesterdayDate),
        subjectCode: code,
        type: "Flashcards",
        typeLabel: `Day +${rev.interval_days} Revision`,
        time: formatShortTime(rev.created_at),
        completedDateTime: `Due ${rev.due_date}`,
        title: `${topic?.name ?? "Topic"} — Recall Check`,
        description: `Completed spaced repetition stage ${rev.stage + 1} (+${rev.interval_days}d interval).`,
        rightTag: `+${rev.interval_days}d Done`,
        rightTagTone: "sage",
        unitLabel: subject?.name ?? "Revision",
        duration: `Stage ${rev.stage + 1}`,
        durationSub: `Due ${rev.due_date}`,
        cognitiveScore: "Retained",
        cognitiveSub: "Spaced repetition",
        verification: "Verified",
        verificationSub: "public.revisions",
        totalYield: "+15 XP",
        yieldSub: "Revision bonus",
        aiAuditNote:
          "Completed spaced review strengthens long-term exam retention.",
      },
    });
  }

  for (const attempt of attempts) {
    const topicId = quizTopicMap.get(attempt.quiz_id);
    const topic = topicId ? topicMap.get(topicId) : undefined;
    const subject = topic ? subjectMap.get(topic.subject_id) : undefined;
    const code = subject ? shortCode(subject.name) : "QUIZ";
    const pct = Math.round((attempt.score / attempt.total) * 100);
    const eventDate = formatUtcDateIso(new Date(attempt.created_at));

    recordsWithTs.push({
      ts: attempt.created_at,
      record: {
        id: `quiz-${attempt.id}`,
        logId: `QZ-${attempt.id.slice(0, 6).toUpperCase()}`,
        groupId: classifyGroup(eventDate, todayDate, yesterdayDate),
        subjectCode: code,
        type: "Checklist",
        typeLabel: "Quiz Attempt",
        time: formatShortTime(attempt.created_at),
        completedDateTime: `${eventDate} · ${formatShortTime(attempt.created_at)}`,
        title: `${topic?.name ?? "Topic"} — Recall Quiz`,
        description: `Scored ${attempt.score}/${attempt.total} (${pct}%) on active recall MCQs.`,
        rightTag: `${pct}%`,
        rightTagTone: pct >= 80 ? "sage" : pct >= 50 ? "amber" : "crimson",
        unitLabel: subject?.name ?? "Quiz",
        duration: `${attempt.total} Qs`,
        durationSub: "MCQ attempt",
        cognitiveScore: `${pct}%`,
        cognitiveSub: `${attempt.score}/${attempt.total} correct`,
        verification: "Recorded",
        verificationSub: "public.quiz_attempts",
        totalYield: pct >= 80 ? "+25 XP" : "+10 XP",
        yieldSub: "Quiz score reward",
        aiAuditNote:
          pct < 60
            ? "Flagged for weak-topic review and follow-up scheduling."
            : "Confidence score updated from live quiz performance.",
      },
    });
  }

  for (const paper of papers) {
    const subject = subjectMap.get(paper.subject_id);
    const code = subject ? shortCode(subject.name) : "PYQ";
    const fileName = paper.file_path.split("/").pop() ?? paper.file_path;
    const eventDate = formatUtcDateIso(new Date(paper.created_at));

    recordsWithTs.push({
      ts: paper.created_at,
      record: {
        id: `pyq-${paper.id}`,
        logId: `PYQ-${paper.id.slice(0, 6).toUpperCase()}`,
        groupId: classifyGroup(eventDate, todayDate, yesterdayDate),
        subjectCode: code,
        type: "Ingestion",
        typeLabel: "PYQ Paper Uploaded",
        time: formatShortTime(paper.created_at),
        completedDateTime: `${eventDate} · ${formatShortTime(paper.created_at)}`,
        title: `${subject?.name ?? "Subject"} Past Paper (${paper.year ?? "Undated"})`,
        description: `Uploaded ${fileName} to private Supabase Storage and extracted PYQs.`,
        rightTag: paper.year ? String(paper.year) : "PDF/DOCX",
        rightTagTone: "neutral",
        unitLabel: subject?.name ?? "PYQ Corpus",
        duration: "Indexed",
        durationSub: "pg_trgm similarity",
        cognitiveScore: "Analyzed",
        cognitiveSub: "pyq_questions",
        verification: "Stored",
        verificationSub: "uploads bucket",
        totalYield: "0 XP",
        yieldSub: "Importance calibration",
        attachments: [{ name: fileName, size: "Private Storage" }],
        aiAuditNote:
          "Past paper questions feed duplicate detection and topic importance weights.",
      },
    });
  }

  for (const ach of achievements) {
    const eventDate = formatUtcDateIso(new Date(ach.unlocked_at));
    recordsWithTs.push({
      ts: ach.unlocked_at,
      record: {
        id: `ach-${ach.id}`,
        logId: `ACH-${ach.id.slice(0, 6).toUpperCase()}`,
        groupId: classifyGroup(eventDate, todayDate, yesterdayDate),
        subjectCode: "nap39",
        type: "Badge",
        typeLabel: "Achievement Unlocked",
        time: formatShortTime(ach.unlocked_at),
        completedDateTime: `${eventDate} · ${formatShortTime(ach.unlocked_at)}`,
        title: `Badge Unlocked: ${ach.code}`,
        description: `Earned milestone badge ${ach.code} in your nap39 study record.`,
        rightTag: "Unlocked",
        rightTagTone: "amber",
        unitLabel: "Gamification",
        duration: "Milestone",
        durationSub: "Permanent badge",
        cognitiveScore: ach.code,
        cognitiveSub: "Verified rule",
        verification: "Synced",
        verificationSub: "public.achievements",
        totalYield: "Badge",
        yieldSub: "XP milestone",
        aiAuditNote: "Deterministic achievement trigger recorded on completion.",
      },
    });
  }

  recordsWithTs.sort((a, b) => b.ts.localeCompare(a.ts));
  const records = recordsWithTs.map((item) => item.record);

  const sessionsDoneCount = sessions.filter((s) => s.status === "done").length;
  const revisionsDoneCount = revisions.filter((r) => r.done).length;
  const kpis: KpiMetric[] = [
    {
      id: "sessions-done",
      label: "Sessions Completed",
      value: String(sessionsDoneCount),
      unit: `/ ${sessions.length}`,
      helper: "Synced from study_sessions",
      icon: "check",
    },
    {
      id: "revisions-done",
      label: "Revisions Completed",
      value: String(revisionsDoneCount),
      unit: `/ ${revisions.length}`,
      helper: "Spaced repetition log",
      icon: "clock",
    },
    {
      id: "quiz-attempts",
      label: "Quiz Attempts",
      value: String(attempts.length),
      unit: "runs",
      helper: "Recall test history",
      icon: "brain",
    },
    {
      id: "badges-uploads",
      label: "Badges & PYQs",
      value: String(achievements.length + papers.length),
      unit: "items",
      helper: `${achievements.length} badges · ${papers.length} papers`,
      icon: "award",
    },
  ];

  const todayCount = records.filter((r) => r.groupId === "today").length;
  const yesterdayCount = records.filter((r) => r.groupId === "yesterday").length;
  const earlierCount = records.filter((r) => r.groupId === "earlier").length;

  const groups: HistoryGroup[] = [
    {
      id: "today",
      label: "Today",
      dateLabel: todayDate,
      summaryPill: `${todayCount} event${todayCount === 1 ? "" : "s"}`,
    },
    {
      id: "yesterday",
      label: "Yesterday",
      dateLabel: yesterdayDate,
      summaryPill: `${yesterdayCount} event${yesterdayCount === 1 ? "" : "s"}`,
    },
    {
      id: "earlier",
      label: "Earlier Activity",
      dateLabel: "Archive",
      summaryPill: `${earlierCount} event${earlierCount === 1 ? "" : "s"}`,
    },
  ];

  const subjectFilters = Array.from(
    new Set(records.map((r) => r.subjectCode).filter(Boolean))
  );

  return {
    ...createEmptyHistoryData(todayDate),
    kpis,
    subjectFilters,
    groups,
    records,
    totalArchiveCount: records.length,
  };
}
