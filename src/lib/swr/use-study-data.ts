"use client";

import useSWR, { useSWRConfig } from "swr";
import type { StudySessionWithDetails } from "@/lib/db/schedule";
import type { SubjectWithStats, TopicWithSubject } from "@/lib/db/subjects";

export const SWR_KEYS = {
  subjects: "/api/subjects",
  topics: "/api/topics",
  sessions: "/api/schedule/sessions",
} as const;

export function topicsBySubjectKey(subjectId: string): string {
  return `/api/topics?subjectId=${encodeURIComponent(subjectId)}`;
}

export function useSubjectsCache(initialSubjects: SubjectWithStats[]) {
  const res = useSWR<{ subjects: SubjectWithStats[] }>(SWR_KEYS.subjects, {
    fallbackData: { subjects: initialSubjects },
    revalidateOnMount: initialSubjects.length === 0,
  });

  return {
    subjects: res.data?.subjects ?? initialSubjects,
    isValidating: res.isValidating,
    mutateSubjects: res.mutate,
  };
}

export function useTopicsCache(
  initialTopics: TopicWithSubject[],
  subjectId?: string
) {
  const key = subjectId ? topicsBySubjectKey(subjectId) : SWR_KEYS.topics;
  const res = useSWR<{ topics: TopicWithSubject[] }>(key, {
    fallbackData: { topics: initialTopics },
    revalidateOnMount: initialTopics.length === 0,
  });

  return {
    topics: res.data?.topics ?? initialTopics,
    isValidating: res.isValidating,
    mutateTopics: res.mutate,
  };
}

export function useSessionsCache(initialSessions: StudySessionWithDetails[]) {
  const res = useSWR<{ sessions: StudySessionWithDetails[] }>(SWR_KEYS.sessions, {
    fallbackData: { sessions: initialSessions },
    revalidateOnMount: initialSessions.length === 0,
  });

  return {
    sessions: res.data?.sessions ?? initialSessions,
    isValidating: res.isValidating,
    mutateSessions: res.mutate,
  };
}

export function useInvalidateStudyCaches() {
  const { mutate } = useSWRConfig();

  return (keys: ReadonlyArray<string> = [SWR_KEYS.subjects, SWR_KEYS.topics, SWR_KEYS.sessions]) => {
    for (const key of keys) {
      void mutate(key);
    }
  };
}
