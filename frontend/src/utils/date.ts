export function formatRelativeTime(dateInput?: string | Date | null): string {
  if (!dateInput) return "Recently";
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) return "Recently";

  const now = new Date();
  const diffInSeconds = Math.max(0, Math.floor((now.getTime() - date.getTime()) / 1000));

  if (diffInSeconds < 60) {
    return "Just now";
  }

  const diffInMinutes = Math.floor(diffInSeconds / 60);
  if (diffInMinutes < 60) {
    return `${diffInMinutes} minute${diffInMinutes === 1 ? "" : "s"} ago`;
  }

  const diffInHours = Math.floor(diffInMinutes / 60);
  if (diffInHours < 24) {
    return `${diffInHours} hour${diffInHours === 1 ? "" : "s"} ago`;
  }

  const diffInDays = Math.floor(diffInHours / 24);
  if (diffInDays < 30) {
    return `${diffInDays} day${diffInDays === 1 ? "" : "s"} ago`;
  }

  const diffInMonths = Math.floor(diffInDays / 30);
  if (diffInMonths < 12) {
    return `${diffInMonths} month${diffInMonths === 1 ? "" : "s"} ago`;
  }

  const diffInYears = Math.floor(diffInDays / 365);
  return `${diffInYears} year${diffInYears === 1 ? "" : "s"} ago`;
}

export function formatDate(dateInput?: string | Date | null): string {
  if (!dateInput) return "";
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

const DATE_ONLY_PREFIX_REGEX = /^(\d{4}-\d{2}-\d{2})/;

/**
 * Returns today's calendar date as YYYY-MM-DD in local time for `<input type="date">`.
 */
export function getTodayDateInputValue(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Extracts a YYYY-MM-DD string from a saved date-only or UTC-midnight ISO string
 * without local timezone shifting.
 */
export function toDateInputValue(dateInput?: string | null): string {
  if (!dateInput) return "";
  const match = DATE_ONLY_PREFIX_REGEX.exec(dateInput.trim());
  if (match) {
    return match[1]!;
  }
  const parsed = new Date(dateInput);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toISOString().slice(0, 10);
}

/**
 * Formats a date-only value (YYYY-MM-DD or UTC-midnight ISO string) in UTC
 * so the calendar day never shifts across browser timezones.
 */
export function formatDateOnly(dateInput?: string | null): string {
  const ymd = toDateInputValue(dateInput);
  if (!ymd) return "";
  const utcDate = new Date(`${ymd}T00:00:00.000Z`);
  if (Number.isNaN(utcDate.getTime())) return "";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(utcDate);
}

const CANONICAL_TIMEZONE = "Asia/Kolkata";

export function formatScheduledDateTime(
  dateInput?: string | Date | null,
  timeZone: string = CANONICAL_TIMEZONE
): string {
  if (!dateInput) return "—";
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) return "—";
  const formatted = new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone,
  }).format(date);
  return timeZone === CANONICAL_TIMEZONE ? `${formatted} IST` : formatted;
}

export function formatTimeRemaining(targetIso?: string | null, nowMs: number = Date.now()): {
  label: string;
  isPast: boolean;
  msRemaining: number;
} {
  if (!targetIso) {
    return { label: "Not scheduled", isPast: false, msRemaining: 0 };
  }
  const target = new Date(targetIso).getTime();
  if (Number.isNaN(target)) {
    return { label: "Invalid schedule", isPast: false, msRemaining: 0 };
  }
  const diff = target - nowMs;
  const abs = Math.abs(diff);
  const days = Math.floor(abs / (24 * 60 * 60 * 1000));
  const hours = Math.floor((abs % (24 * 60 * 60 * 1000)) / (60 * 60 * 1000));
  const minutes = Math.floor((abs % (60 * 60 * 1000)) / (60 * 1000));

  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0 || days > 0) parts.push(`${hours}h`);
  parts.push(`${minutes}m`);

  if (diff <= 0) {
    return {
      label: abs < 60_000 ? "Due now" : `${parts.join(" ")} elapsed`,
      isPast: true,
      msRemaining: diff,
    };
  }

  return {
    label: `Starts in ${parts.join(" ")}`,
    isPast: false,
    msRemaining: diff,
  };
}

const KOLKATA_DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const KOLKATA_TIME_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;
const KOLKATA_OFFSET_MS = 330 * 60 * 1000;

export function parseKolkataScheduleMs(dateStr?: string | null, timeStr?: string | null): number | null {
  if (!dateStr || !timeStr) return null;
  const dateKey = toDateInputValue(dateStr);
  const dMatch = KOLKATA_DATE_ONLY_REGEX.exec(dateKey);
  const tMatch = KOLKATA_TIME_REGEX.exec(timeStr.trim());
  if (!dMatch || !tMatch) return null;

  const year = Number(dMatch[1]);
  const month = Number(dMatch[2]);
  const day = Number(dMatch[3]);
  const hour = Number(tMatch[1]);
  const minute = Number(tMatch[2]);

  const verify = new Date(Date.UTC(year, month - 1, day));
  if (
    verify.getUTCFullYear() !== year ||
    verify.getUTCMonth() !== month - 1 ||
    verify.getUTCDate() !== day
  ) {
    return null;
  }

  return Date.UTC(year, month - 1, day, hour, minute, 0, 0) - KOLKATA_OFFSET_MS;
}

export interface ScheduleCompletionResolutionInput {
  status?: string;
  executionDetails?: {
    executionStatus?: string;
    actualStartedAt?: string;
    expectedStartDate?: string;
    completionStatus?: string;
    activeSchedule?: {
      scheduledDate?: string;
      dateKey?: string;
      scheduledCompletionAt?: string;
      completionTimeOfDay?: string;
      executionRoadmap?: { endTime: string; order: number }[];
    };
  };
  selectedProposal?: {
    executionRoadmap?: { endTime: string; order: number }[];
  };
}

/**
 * Resolves the authoritative scheduled completion timestamp (ms UTC) from
 * activeSchedule's final roadmap item endTime (in Asia/Kolkata), falling back to
 * expectedStartDate + selectedProposal.executionRoadmap[last].endTime.
 */
export function resolveScheduledCompletionMs(issue?: ScheduleCompletionResolutionInput | null): number | null {
  if (!issue?.executionDetails) return null;
  const active = issue.executionDetails.activeSchedule;
  if (active) {
    if (active.executionRoadmap && active.executionRoadmap.length > 0 && (active.scheduledDate || active.dateKey)) {
      const sorted = [...active.executionRoadmap].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      const last = sorted[sorted.length - 1];
      const ms = parseKolkataScheduleMs(active.scheduledDate || active.dateKey, last?.endTime);
      if (ms !== null) return ms;
    }
    if (active.scheduledCompletionAt) {
      const parsed = new Date(active.scheduledCompletionAt).getTime();
      if (!Number.isNaN(parsed)) return parsed;
    }
    if (active.completionTimeOfDay && (active.scheduledDate || active.dateKey)) {
      const ms = parseKolkataScheduleMs(active.scheduledDate || active.dateKey, active.completionTimeOfDay);
      if (ms !== null) return ms;
    }
  }

  const expectedDate = issue.executionDetails.expectedStartDate;
  const propRoadmap = issue.selectedProposal?.executionRoadmap;
  if (expectedDate && propRoadmap && propRoadmap.length > 0) {
    const sorted = [...propRoadmap].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const last = sorted[sorted.length - 1];
    return parseKolkataScheduleMs(expectedDate, last?.endTime);
  }

  return null;
}

export function isCompletionEligible(
  issue?: ScheduleCompletionResolutionInput | null,
  nowMs: number = Date.now()
): boolean {
  if (!issue || issue.status !== "PLANNED") return false;
  const exec = issue.executionDetails;
  if (!exec) return false;
  if (exec.executionStatus !== "ONGOING" || !exec.actualStartedAt) return false;
  if (exec.completionStatus === "PENDING") return false;
  const completionMs = resolveScheduledCompletionMs(issue);
  if (completionMs === null) return false;
  return nowMs >= completionMs;
}
