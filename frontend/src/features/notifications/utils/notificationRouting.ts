import type { NotificationItem, NotificationType } from "../types/notificationTypes";

export interface NotificationRouteContext {
  isAdmin: boolean;
  isAdminContext: boolean;
  isProviderContext: boolean;
}

export interface NotificationDestination {
  to: string;
  label: string;
}

export function getNotificationDestination(
  item: Pick<NotificationItem, "type" | "issueId" | "proposalId" | "metadata">,
  ctx: NotificationRouteContext
): NotificationDestination | null {
  const { isAdmin, isAdminContext, isProviderContext } = ctx;
  const adminView = isAdmin || isAdminContext;

  if (item.type === "EXPECTED_START_DATE_SUBMITTED" && adminView) {
    return {
      to: item.issueId
        ? `/admin/provider-releases?tab=ready&issueId=${item.issueId}`
        : "/admin/provider-releases",
      label: "View Provider Releases",
    };
  }

  if (item.type === "COMPLETION_PROOF_SUBMITTED" && adminView && item.issueId) {
    return {
      to: `/admin/issues/${item.issueId}`,
      label: "Review Completion Proof",
    };
  }

  if (item.type === "PERMISSION_SUBMITTED" && adminView) {
    return {
      to: "/admin/noc-management?reviewStatus=PENDING",
      label: "Review NOC Submission",
    };
  }

  if (item.type === "OPERATIONAL_SUPPORT_RELEASED" && isProviderContext) {
    return {
      to: "/provider/wallet?tab=transactions",
      label: "View Wallet",
    };
  }

  if (item.type === "GOAL_REACHED" && isProviderContext) {
    return {
      to: item.issueId
        ? `/provider/goal-reached?issueId=${item.issueId}`
        : "/provider/goal-reached",
      label: "View Goal Reached",
    };
  }

  if (
    (item.type === "WORK_POSTPONEMENT_REQUESTED" ||
      item.type === "WORK_DELAYED" ||
      item.type === "WORK_RESCHEDULED" ||
      item.type === "WORK_STARTED") &&
    adminView
  ) {
    return {
      to: item.issueId
        ? `/admin/provider-releases?tab=awaiting&issueId=${item.issueId}`
        : "/admin/provider-releases?tab=awaiting",
      label: "View Awaiting Completion",
    };
  }

  if (
    (item.type === "WORK_POSTPONEMENT_APPROVED" ||
      item.type === "WORK_POSTPONEMENT_REJECTED" ||
      item.type === "WORK_RESCHEDULED" ||
      item.type === "WORK_STARTED" ||
      item.type === "WORK_DELAYED" ||
      item.type === "COMPLETION_PROOF_REJECTED" ||
      item.type === "ISSUE_RESOLVED") &&
    isProviderContext
  ) {
    return {
      to: item.issueId
        ? `/provider/issues/${item.issueId}`
        : "/provider/assigned-work",
      label: "View Execution",
    };
  }

  if (
    (item.type === "PROPOSAL_SELECTED" ||
      item.type === "PERMISSION_APPROVED" ||
      item.type === "PERMISSION_REJECTED") &&
    isProviderContext
  ) {
    return {
      to: item.issueId
        ? `/provider/issues/${item.issueId}`
        : "/provider/noc-management",
      label: "View Assigned Project",
    };
  }

  if (item.type === "PROPOSAL_NOT_SELECTED" && isProviderContext) {
    return {
      to: "/provider/issues",
      label: "Browse Opportunities",
    };
  }

  if (item.issueId) {
    if (isAdminContext) {
      return {
        to: `/admin/issues/${item.issueId}`,
        label: "View Issue",
      };
    }
    if (isProviderContext) {
      return {
        to: `/provider/issues/${item.issueId}`,
        label: "View Issue",
      };
    }
    return {
      to: `/issues/${item.issueId}`,
      label: "View Issue",
    };
  }

  return null;
}

export function getNotificationTone(
  type: NotificationType | string
): "emerald" | "blue" | "indigo" | "amber" | "red" | "slate" {
  switch (type) {
    case "PROPOSAL_SELECTED":
    case "GOAL_REACHED":
    case "PERMISSION_APPROVED":
    case "OPERATIONAL_SUPPORT_RELEASED":
    case "WORK_POSTPONEMENT_APPROVED":
    case "WORK_STARTED":
    case "ISSUE_RESOLVED":
      return "emerald";
    case "REPORTER_PROPOSAL_SELECTED":
    case "PRIVATE_ISSUE_MEMBER_ADDED":
      return "blue";
    case "EXPECTED_START_DATE_SUBMITTED":
    case "WORK_RESCHEDULED":
      return "indigo";
    case "PERMISSION_REJECTED":
    case "WORK_POSTPONEMENT_REJECTED":
    case "COMPLETION_PROOF_REJECTED":
      return "red";
    case "PROPOSAL_NOT_SELECTED":
    case "SYSTEM":
      return "slate";
    default:
      return "amber";
  }
}
