import type { Issue, IssueStatus } from "../types/issue";

export type ProposalFundingType = "COMMUNITY_FUNDING" | "NGO_OWN_FUNDING";

export const COMMUNITY_ACTIVITY_REGISTRATION_ELIGIBLE_STATUSES: readonly IssueStatus[] = [
  "FUNDRAISING",
  "GOAL_REACHED",
] as const;

export function resolveIssueFundingType(
  issue?: Pick<Issue, "fundingSnapshot" | "selectedProposal"> | null
): ProposalFundingType | undefined {
  if (!issue) return undefined;
  if (issue.fundingSnapshot?.fundingType) {
    return issue.fundingSnapshot.fundingType;
  }
  if (issue.selectedProposal?.fundingType) {
    return issue.selectedProposal.fundingType;
  }
  if (issue.selectedProposal?.ngoDetails) {
    return issue.selectedProposal.ngoDetails.requiresFunding
      ? "COMMUNITY_FUNDING"
      : "NGO_OWN_FUNDING";
  }
  return undefined;
}

export function hasCommunityActivityWorkStarted(
  issue?: Pick<Issue, "status" | "executionDetails"> | null
): boolean {
  if (!issue) return false;
  if (
    issue.status === "ONGOING" ||
    issue.status === "COMPLETED" ||
    issue.status === "RESOLVED"
  ) {
    return true;
  }
  const exec = issue.executionDetails;
  if (!exec) return false;
  if (exec.actualStartedAt) return true;
  if (exec.executionStatus === "ONGOING") return true;
  if (exec.completionSubmittedAt || exec.completionStatus) return true;
  if (exec.scheduleHistory?.some((entry) => entry.eventType === "WORK_STARTED")) {
    return true;
  }
  return false;
}

export function isCommunityActivityRegistrationStatusOpen(
  status: IssueStatus
): boolean {
  return COMMUNITY_ACTIVITY_REGISTRATION_ELIGIBLE_STATUSES.includes(status);
}

export function isCommunityActivityRegistrationOpenForIssue(
  issue: Pick<
    Issue,
    "status" | "fundingSnapshot" | "selectedProposal" | "executionDetails"
  > & {
    permissionReview?: { status?: string } | null;
  }
): boolean {
  const fundingType = resolveIssueFundingType(issue);
  if (fundingType === "NGO_OWN_FUNDING") {
    if (issue.status !== "PLANNED") return false;
    if (issue.permissionReview && issue.permissionReview.status !== "APPROVED") {
      return false;
    }
    return !hasCommunityActivityWorkStarted(issue);
  }
  return isCommunityActivityRegistrationStatusOpen(issue.status);
}

export function getClosedRegistrationNotice(
  status: IssueStatus,
  issue?: Pick<
    Issue,
    "status" | "fundingSnapshot" | "selectedProposal" | "executionDetails"
  >
): string {
  const fundingType = resolveIssueFundingType(issue);

  switch (status) {
    case "PERMISSION_PENDING":
      return "Registration opens once authority permission is approved.";
    case "PLANNED":
      if (fundingType === "NGO_OWN_FUNDING") {
        if (hasCommunityActivityWorkStarted(issue)) {
          return "Registration is closed because work execution has started.";
        }
        return "Community activity registration is currently closed.";
      }
      return "Registration is closed because this activity has already moved to planned execution.";
    case "ONGOING":
      return fundingType === "NGO_OWN_FUNDING"
        ? "Registration is closed because work execution has started."
        : "Registration is closed because this activity has already moved to planned execution.";
    case "RESOLVED":
    case "COMPLETED":
      return "This community activity has concluded and registration is closed.";
    case "REJECTED":
      return "Registration is closed for this issue.";
    default:
      return "Community activity registration is currently closed.";
  }
}
