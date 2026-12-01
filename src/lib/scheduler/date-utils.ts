const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Parses a `"YYYY-MM-DD"` date string into a UTC Date at midnight.
 */
export function parseIsoDateUtc(dateStr: string): Date {
  const match = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    throw new Error(`Invalid ISO date string: "${dateStr}". Expected YYYY-MM-DD.`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  return new Date(Date.UTC(year, month, day));
}

export function formatUtcDateIso(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function addDaysIso(dateStr: string, days: number): string {
  const base = parseIsoDateUtc(dateStr);
  return formatUtcDateIso(new Date(base.getTime() + days * MS_PER_DAY));
}

/**
 * Returns whole calendar days from `fromDate` to `toDate` (`toDate - fromDate`).
 */
export function diffDaysIso(fromDate: string, toDate: string): number {
  const start = parseIsoDateUtc(fromDate).getTime();
  const end = parseIsoDateUtc(toDate).getTime();
  return Math.round((end - start) / MS_PER_DAY);
}

/**
 * Enumerates all `"YYYY-MM-DD"` dates from `startDate` through `endDate` (inclusive),
 * excluding any date present in `blockedDays`.
 */
export function enumerateStudyDays(
  startDate: string,
  endDate: string,
  blockedDays: ReadonlySet<string>
): string[] {
  const totalSpan = diffDaysIso(startDate, endDate);
  if (totalSpan < 0) {
    return [];
  }

  const days: string[] = [];
  for (let offset = 0; offset <= totalSpan; offset++) {
    const candidate = addDaysIso(startDate, offset);
    if (!blockedDays.has(candidate)) {
      days.push(candidate);
    }
  }
  return days;
}

/**
 * Parses `"HH:MM"` (24-hour) into integer minutes since midnight (`0..1440`).
 */
export function parseTimeToMinutes(timeStr: string): number {
  const match = timeStr.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) {
    throw new Error(`Invalid time string: "${timeStr}". Expected HH:MM.`);
  }
  const hours = Number(match[1]);
  const mins = Number(match[2]);
  if (hours < 0 || hours > 24 || mins < 0 || mins > 59 || (hours === 24 && mins > 0)) {
    throw new Error(`Out-of-range time string: "${timeStr}".`);
  }
  return hours * 60 + mins;
}

/**
 * Formats integer minutes from midnight (including >1440 overnight wrap) as `"HH:MM"`.
 */
export function formatMinutesToTime(totalMinutes: number): string {
  const normalized = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const hours = String(Math.floor(normalized / 60)).padStart(2, "0");
  const mins = String(normalized % 60).padStart(2, "0");
  return `${hours}:${mins}`;
}
