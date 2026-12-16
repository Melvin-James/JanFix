import type { Issue, IssueStatus } from "../types/issue";

const OPEN_PARTICIPATION_STATUSES: readonly IssueStatus[] = [
  "FUNDRAISING",
  "PLANNED",
  "ONGOING",
];

const UPCOMING_PIPELINE_STATUSES: readonly IssueStatus[] = [
  "GOAL_REACHED",
  "PERMISSION_PENDING",
];

function getActivityScheduleTimestamp(issue: Issue): number | null {
  const scheduledStart = issue.executionDetails?.activeSchedule?.scheduledStartAt;
  if (scheduledStart) {
    const ms = new Date(scheduledStart).getTime();
    if (!Number.isNaN(ms)) return ms;
  }

  const expectedStart = issue.executionDetails?.expectedStartDate;
  if (expectedStart) {
    const ms = new Date(expectedStart).getTime();
    if (!Number.isNaN(ms)) return ms;
  }

  return null;
}

function getRecencyTimestamp(issue: Issue): number {
  const raw = issue.updatedAt || issue.createdAt;
  if (!raw) return 0;
  const ms = new Date(raw).getTime();
  return Number.isNaN(ms) ? 0 : ms;
}

/**
 * Deterministically selects the best public community activity for the homepage feature card:
 * 1. Open participation activities (FUNDRAISING, PLANNED, ONGOING), preferring upcoming scheduled dates
 * 2. Active pipeline activities (GOAL_REACHED, PERMISSION_PENDING)
 * 3. Most recently updated/created public community activity fallback
 */
export function selectFeaturedCommunityActivity(
  activities: Issue[],
  nowMs: number = Date.now()
): Issue | null {
  const eligible = activities.filter(
    (issue) =>
      Boolean(issue.isCommunityIssue) &&
      issue.visibility === "PUBLIC" &&
      issue.status !== "REJECTED"
  );

  if (eligible.length === 0) {
    return null;
  }

  const rankTier = (status: IssueStatus): number => {
    if (OPEN_PARTICIPATION_STATUSES.includes(status)) return 0;
    if (UPCOMING_PIPELINE_STATUSES.includes(status)) return 1;
    return 2;
  };

  const sorted = [...eligible].sort((a, b) => {
    const tierDiff = rankTier(a.status) - rankTier(b.status);
    if (tierDiff !== 0) return tierDiff;

    const aSched = getActivityScheduleTimestamp(a);
    const bSched = getActivityScheduleTimestamp(b);
    const aUpcoming = aSched !== null && aSched >= nowMs;
    const bUpcoming = bSched !== null && bSched >= nowMs;

    if (aUpcoming && !bUpcoming) return -1;
    if (!aUpcoming && bUpcoming) return 1;
    if (aUpcoming && bUpcoming && aSched !== null && bSched !== null && aSched !== bSched) {
      return aSched - bSched; // Soonest upcoming activity first
    }

    return getRecencyTimestamp(b) - getRecencyTimestamp(a);
  });

  return sorted[0] ?? null;
}
