import { revalidateTag } from "next/cache";

export type UserCacheScope =
  | "dashboard"
  | "profile"
  | "subjects"
  | "topics"
  | "sessions"
  | "schedule"
  | "revisions"
  | "quizzes"
  | "history"
  | "rewards"
  | "pyq"
  | "llm-usage";

export function userTag(userId: string, scope?: UserCacheScope): string {
  return scope ? `${scope}:${userId}` : `user:${userId}`;
}

export function subjectTag(subjectId: string): string {
  return `subject:${subjectId}`;
}

export function topicTag(topicId: string): string {
  return `topic:${topicId}`;
}

export function shareTag(token: string): string {
  return `share:${token}`;
}

/**
 * Immediately expires tagged `"use cache"` entries in Route Handlers using `{ expire: 0 }`.
 */
export function invalidateUserDataTags(
  userId: string,
  scopes: readonly UserCacheScope[],
  extraTags: readonly string[] = []
): void {
  const tags = new Set<string>([
    userTag(userId),
    ...scopes.map((scope) => userTag(userId, scope)),
    ...extraTags,
  ]);

  for (const tag of tags) {
    try {
      revalidateTag(tag, { expire: 0 });
    } catch {
      // Ignore outside Next.js request lifecycle (e.g., direct unit tests).
    }
  }
}
