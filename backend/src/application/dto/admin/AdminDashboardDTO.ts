import type { IssueStatus } from "../../../domain/enums/IssueStatus.ts";
import type { IssueVisibility } from "../../../domain/enums/IssueVisibility.ts";
import type { ExecutionStatus } from "../../../domain/enums/ExecutionStatus.ts";
import type { ProposalFundingType } from "../../../domain/enums/ProposalFundingType.ts";
import type { IssueLocation } from "../../../domain/entities/IssueLocation.ts";

export interface AdminDashboardKpisDTO {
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

export interface AdminDashboardSecondaryCountsDTO {
    pendingProviderApplicationsCount: number;
    resolvedProjectsCount: number;
}

export interface AdminDashboardReportedIssueDTO {
    id: string;
    title: string;
    visibility: IssueVisibility;
    categoryName: string;
    location: IssueLocation;
    reporterName: string;
    reporterEmail?: string | undefined;
    createdAt: string;
    elapsedMs: number;
    isReviewEligible: boolean;
    reviewEligibleAt: string;
    remainingInteractionMs: number;
    linkTo: string;
}

export interface AdminDashboardClosedProposalWindowDTO {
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

export interface AdminDashboardReadyReleaseDTO {
    issueId: string;
    title: string;
    categoryName?: string | undefined;
    selectedProviderId: string;
    selectedProviderName: string;
    providerBudgetPaise: number;
    operationalSupportPaise: number;
    goalReachedAt?: string | undefined;
    expectedStartDate?: string | undefined;
    linkTo: string;
}

export interface AdminDashboardPostponementRequestDTO {
    issueId: string;
    title: string;
    categoryName?: string | undefined;
    providerId: string;
    providerName: string;
    referencedScheduledStartAt: string;
    requestedAt: string;
    reasonPreview: string;
    hasProofDocument: boolean;
    linkTo: string;
}

export interface AdminDashboardExecutionSummaryDTO {
    upcomingCount: number;
    rescheduledCount: number;
    postponedCount: number;
    ongoingCount: number;
    delayedCount: number;
}

export interface AdminDashboardCompletionReviewDTO {
    issueId: string;
    title: string;
    fundingType: ProposalFundingType;
    selectedProviderId: string;
    selectedProviderName: string;
    completionSubmittedAt: string;
    proofCount: number;
    firstProofThumbnailUrl?: string | undefined;
    waitingDurationMs: number;
    executionStatus?: ExecutionStatus | undefined;
    linkTo: string;
}

export interface AdminDashboardNgoExecutionItemDTO {
    issueId: string;
    title: string;
    categoryName?: string | undefined;
    providerName: string;
    participationMode?: string | undefined;
    permissionApprovedAt?: string | undefined;
    completionStatus?: "PENDING" | "APPROVED" | "REJECTED" | undefined;
    scheduleNote: string;
    scheduledStartAt?: string | undefined;
    linkTo: string;
}

export type AdminExceptionType =
    | "DELAYED_EXECUTION"
    | "MISSING_ACTIVE_SCHEDULE"
    | "MISSING_OPERATIONAL_RELEASE"
    | "MISSING_COMPLETION_RELEASE"
    | "WALLET_RECONCILIATION_DISCREPANCY";

export interface AdminDashboardExceptionItemDTO {
    id: string;
    type: AdminExceptionType;
    title: string;
    subtitle: string;
    issueId?: string | undefined;
    providerUserId?: string | undefined;
    status?: IssueStatus | undefined;
    executionStatus?: ExecutionStatus | undefined;
    discrepancyPaise?: number | undefined;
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

export interface AdminDashboardActivityItemDTO {
    id: string;
    kind: AdminPlatformActivityKind;
    title: string;
    description: string;
    timestamp: string;
    issueId?: string | undefined;
    linkTo: string;
}

export interface AdminDashboardDTO {
    serverNow: string;
    kpis: AdminDashboardKpisDTO;
    secondaryCounts: AdminDashboardSecondaryCountsDTO;
    recentReportedIssues: AdminDashboardReportedIssueDTO[];
    closedProposalWindows: {
        awaitingSelection: AdminDashboardClosedProposalWindowDTO[];
        noProposals: AdminDashboardClosedProposalWindowDTO[];
    };
    readyForOperationalRelease: AdminDashboardReadyReleaseDTO[];
    executionOversight: {
        statusCounts: AdminDashboardExecutionSummaryDTO;
        postponementRequests: AdminDashboardPostponementRequestDTO[];
    };
    completionReviews: AdminDashboardCompletionReviewDTO[];
    ngoOwnFundedExecution: {
        totalPlannedCount: number;
        items: AdminDashboardNgoExecutionItemDTO[];
        lifecycleNote: string;
    };
    exceptions: AdminDashboardExceptionItemDTO[];
    recentActivity: AdminDashboardActivityItemDTO[];
}
