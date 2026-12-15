import type {
  ExecutionStatus,
  IssueLocation,
  IssueStatus,
  IssueVisibility,
} from "../../issues/types/issue";

export interface AdminDashboardKpis {
  awaitingVerification: {
    totalCount: number;
    eligibleCount: number;
    inWindowCount: number;
  };
  closedProposalWindows: {
    awaitingSelectionCount: number;
    zeroProposalExpiredCount: number;
  };
  nocReviewsPendingCount: number;
  readyForOperationalReleaseCount: number;
  completionAndPostponementReviews: {
    totalUniqueCount: number;
    completionPendingCount: number;
    postponementPendingCount: number;
  };
  delayedAndExceptionalProjects: {
    totalUniqueCount: number;
    delayedCount: number;
    missingScheduleCount: number;
    missingOperationalReleaseCount: number;
    missingCompletionReleaseCount: number;
    walletReconciliationDiscrepancyCount: number;
  };
}

export interface AdminDashboardSecondaryCounts {
  pendingProviderApplicationsCount: number;
  resolvedProjectsCount: number;
}

export interface AdminDashboardReportedIssue {
  id: string;
  title: string;
  visibility: IssueVisibility;
  categoryName: string;
  location: IssueLocation;
  reporterName: string;
  reporterEmail?: string;
  createdAt: string;
  elapsedMs: number;
  isReviewEligible: boolean;
  reviewEligibleAt: string;
  remainingInteractionMs: number;
  linkTo: string;
}

export interface AdminDashboardClosedProposalWindow {
  issueId: string;
  title: string;
  categoryName: string;
  submittedProposalCount: number;
  proposalDeadlineAt: string;
  timeSinceDeadlineMs: number;
  hasProposals: boolean;
  selectionStatusLabel: string;
  linkTo: string;
}

export interface AdminDashboardReadyRelease {
  issueId: string;
  title: string;
  categoryName?: string;
  selectedProviderId: string;
  selectedProviderName: string;
  providerBudgetPaise: number;
  operationalSupportPaise: number;
  goalReachedAt?: string;
  expectedStartDate?: string;
  linkTo: string;
}

export interface AdminDashboardPostponementRequest {
  issueId: string;
  title: string;
  categoryName?: string;
  providerId: string;
  providerName: string;
  referencedScheduledStartAt: string;
  requestedAt: string;
  reasonPreview: string;
  hasProofDocument: boolean;
  linkTo: string;
}

export interface AdminDashboardExecutionSummary {
  upcomingCount: number;
  rescheduledCount: number;
  postponedCount: number;
  ongoingCount: number;
  delayedCount: number;
}

export interface AdminDashboardCompletionReview {
  issueId: string;
  title: string;
  fundingType: "COMMUNITY_FUNDING" | "NGO_OWN_FUNDING";
  selectedProviderId: string;
  selectedProviderName: string;
  completionSubmittedAt: string;
  proofCount: number;
  firstProofThumbnailUrl?: string;
  waitingDurationMs: number;
  executionStatus?: ExecutionStatus;
  linkTo: string;
}

export interface AdminDashboardNgoExecutionItem {
  issueId: string;
  title: string;
  categoryName?: string;
  providerName: string;
  participationMode?: string;
  permissionApprovedAt?: string;
  completionStatus?: "PENDING" | "APPROVED" | "REJECTED";
  scheduleNote: string;
  scheduledStartAt?: string;
  linkTo: string;
}

export type AdminExceptionType =
  | "DELAYED_EXECUTION"
  | "MISSING_ACTIVE_SCHEDULE"
  | "MISSING_OPERATIONAL_RELEASE"
  | "MISSING_COMPLETION_RELEASE"
  | "WALLET_RECONCILIATION_DISCREPANCY";

export interface AdminDashboardExceptionItem {
  id: string;
  type: AdminExceptionType;
  title: string;
  subtitle: string;
  issueId?: string;
  providerUserId?: string;
  status?: IssueStatus;
  executionStatus?: ExecutionStatus;
  discrepancyPaise?: number;
  linkTo: string;
}

export type AdminPlatformActivityKind =
  | "ISSUE_REPORTED"
  | "ISSUE_VERIFIED"
  | "PROPOSAL_SELECTED"
  | "PERMISSION_DECISION"
  | "OPERATIONAL_RELEASE"
  | "COMPLETION_RELEASE"
  | "POSTPONEMENT_EVENT"
  | "WORK_RESCHEDULED"
  | "WORK_STARTED"
  | "COMPLETION_DECISION"
  | "ISSUE_RESOLVED"
  | "PROVIDER_APPLICATION"
  | "ADMIN_NOTIFICATION";

export interface AdminDashboardActivityItem {
  id: string;
  kind: AdminPlatformActivityKind;
  title: string;
  description: string;
  timestamp: string;
  issueId?: string;
  linkTo: string;
}

export interface AdminDashboardData {
  serverNow: string;
  kpis: AdminDashboardKpis;
  secondaryCounts: AdminDashboardSecondaryCounts;
  recentReportedIssues: AdminDashboardReportedIssue[];
  closedProposalWindows: {
    awaitingSelection: AdminDashboardClosedProposalWindow[];
    noProposals: AdminDashboardClosedProposalWindow[];
  };
  readyForOperationalRelease: AdminDashboardReadyRelease[];
  executionOversight: {
    statusCounts: AdminDashboardExecutionSummary;
    postponementRequests: AdminDashboardPostponementRequest[];
  };
  completionReviews: AdminDashboardCompletionReview[];
  ngoOwnFundedExecution: {
    totalPlannedCount: number;
    items: AdminDashboardNgoExecutionItem[];
    lifecycleNote: string;
  };
  exceptions: AdminDashboardExceptionItem[];
  recentActivity: AdminDashboardActivityItem[];
}
