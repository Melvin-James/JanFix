import type { ClientSession } from "mongoose";
import type { Issue } from "../entities/Issue.ts";
import type { Proposal } from "../entities/Proposal.ts";
import type { User } from "../entities/User.ts";
import type { PaginatedResult } from "../../shared/types/Pagination.ts";
import type { IssueStatus } from "../enums/IssueStatus.ts";
import type { IssueVisibility } from "../enums/IssueVisibility.ts";
import type { ExecutionStatus } from "../enums/ExecutionStatus.ts";
import type { NotificationType } from "../enums/NotificationType.ts";
import type { ApplicationStatus } from "../enums/ApplicationStatus.ts";

export interface AdminDashboardRawReportedItem {
    issue: Issue;
    reporterName: string;
    reporterEmail?: string | undefined;
    categoryName: string;
}

export interface AdminDashboardRawClosedWindowItem {
    issueId: string;
    title: string;
    categoryName: string;
    submittedProposalCount: number;
    proposalDeadlineAt: Date;
}

export interface AdminDashboardRawReleaseExceptionItem {
    issueId: string;
    title: string;
    status: IssueStatus;
    executionStatus?: ExecutionStatus | undefined;
    missingOperationalRelease: boolean;
    missingCompletionRelease: boolean;
}

export interface AdminDashboardRawWalletDiscrepancyItem {
    providerUserId: string;
    providerName: string;
    discrepancyPaise: number;
    warnings: string[];
}

export interface AdminDashboardRawActivityRecords {
    issues: Array<{
        id: string;
        title: string;
        status: IssueStatus;
        visibility: IssueVisibility;
        createdAt: Date;
        proposalOpenedAt?: Date | undefined;
        proposalSelectedAt?: Date | undefined;
        permissionApprovedAt?: Date | undefined;
        goalReachedAt?: Date | undefined;
        resolvedAt?: Date | undefined;
        permissionReviewStatus?: "PENDING" | "APPROVED" | "REJECTED" | undefined;
        permissionSubmittedAt?: Date | undefined;
        permissionReviewedAt?: Date | undefined;
        actualStartedAt?: Date | undefined;
        completionStatus?: "PENDING" | "APPROVED" | "REJECTED" | undefined;
        completionSubmittedAt?: Date | undefined;
        completionReviewedAt?: Date | undefined;
        postponementRequestStatus?: string | undefined;
        postponementRequestedAt?: Date | undefined;
        postponementReviewedAt?: Date | undefined;
    }>;
    walletTransactions: Array<{
        id: string;
        issueId: string;
        issueTitle: string;
        type: "OPERATIONAL_SUPPORT" | "COMPLETION_RELEASE";
        amountPaise: number;
        createdAt: Date;
    }>;
    providerApplications: Array<{
        userId: string;
        displayName: string;
        applicationStatus: ApplicationStatus;
        submittedAt?: Date | undefined;
        reviewedAt?: Date | undefined;
    }>;
    adminNotifications: Array<{
        id: string;
        type: NotificationType;
        title: string;
        message: string;
        issueId?: string | undefined;
        proposalId?: string | undefined;
        createdAt: Date;
    }>;
}

export interface AdminDashboardRawSummary {
    awaitingVerificationEligibleCount: number;
    awaitingVerificationInWindowCount: number;
    recentReportedItems: AdminDashboardRawReportedItem[];
    closedWindowsAwaitingSelectionCount: number;
    closedWindowsZeroProposalsCount: number;
    closedWindowsAwaitingSelection: AdminDashboardRawClosedWindowItem[];
    closedWindowsNoProposals: AdminDashboardRawClosedWindowItem[];
    nocReviewsPendingCount: number;
    readyForOperationalReleaseCount: number;
    readyForOperationalReleaseItems: AdminFundReleaseIssueItem[];
    completionAndPostponementUniqueCount: number;
    completionPendingCount: number;
    postponementPendingCount: number;
    executionStatusCounts: {
        upcomingCount: number;
        rescheduledCount: number;
        postponedCount: number;
        ongoingCount: number;
        delayedCount: number;
    };
    postponementRequests: AdminFundReleaseIssueItem[];
    awaitingCompletionReviews: AdminFundReleaseIssueItem[];
    ngoOwnFundedPlannedCount: number;
    ngoOwnFundedPlannedItems: AdminFundReleaseIssueItem[];
    delayedItems: Issue[];
    delayedCount: number;
    missingScheduleItems: Issue[];
    missingScheduleCount: number;
    releaseExceptionItems: AdminDashboardRawReleaseExceptionItem[];
    missingOperationalReleaseCount: number;
    missingCompletionReleaseCount: number;
    walletDiscrepancyItems: AdminDashboardRawWalletDiscrepancyItem[];
    pendingProviderApplicationsCount: number;
    resolvedProjectsCount: number;
    activityRecords: AdminDashboardRawActivityRecords;
}

export interface IssueFilters {
    status?: IssueStatus | string | undefined;
    visibility?: IssueVisibility | string | undefined;
    category?: string | undefined;
    search?: string | undefined;
    isCommunityIssue?: boolean | undefined;
}

export interface AdminIssueFilters {
    status?: IssueStatus | string | undefined;
    visibility?: IssueVisibility | string | undefined;
    category?: string | undefined;
    search?: string | undefined;
}

export interface ProviderGoalReachedIssueItem {
    issue: Issue;
    selectedProposal: Proposal;
}

export interface AdminFundReleaseIssueItem {
    issue: Issue;
    selectedProposal: Proposal;
    providerUser: User | null;
}

export interface AdminAwaitingCompletionFilters {
    search?: string | undefined;
    completionStatus?: "ALL" | "PENDING" | "REJECTED" | "NOT_SUBMITTED" | undefined;
    executionStatus?:
        | "ALL"
        | "UPCOMING"
        | "POSTPONEMENT_REQUESTED"
        | "POSTPONED"
        | "RESCHEDULED"
        | "ONGOING"
        | "DELAYED"
        | "MISSING_SCHEDULE"
        | undefined;
}

export interface ReviewEligibleIssueItem {
    issue: Issue;
    reporter: {
        id: string;
        fullName: string;
        email?: string | undefined;
    };
    category: {
        id: string;
        name: string;
    };
    upvoteCount: number;
    commentCount: number;
}

export interface IIssueRepository {
    create(issue: Partial<Issue>): Promise<Issue>;
    findById(id: string): Promise<Issue | null>;
    findByUserId(
        userId: string,
        page: number,
        pageSize: number,
        filters?: IssueFilters
    ): Promise<PaginatedResult<Issue>>;
    findAllPaginated(
        page: number,
        pageSize: number,
        filters?: IssueFilters
    ): Promise<PaginatedResult<Issue>>;
    findFeedIssues(
        page: number,
        pageSize: number,
        filters?: IssueFilters,
        requestingUserId?: string
    ): Promise<PaginatedResult<Issue>>;
    findProviderIssues(
        page: number,
        pageSize: number,
        providerCategoryIds: string[],
        filters?: { category?: string | undefined; search?: string | undefined; visibility?: string | undefined },
        serverNow?: Date
    ): Promise<PaginatedResult<Issue>>;
    findReviewEligibleIssues(
        page: number,
        pageSize: number,
        filters?: AdminIssueFilters,
        serverNow?: Date
    ): Promise<PaginatedResult<ReviewEligibleIssueItem>>;
    findProviderGoalReachedIssues(
        providerUserId: string,
        page: number,
        pageSize: number,
        filters?: { search?: string | undefined }
    ): Promise<PaginatedResult<ProviderGoalReachedIssueItem>>;
    findAdminFundReleaseIssues(
        page: number,
        pageSize: number,
        filters?: { search?: string | undefined }
    ): Promise<PaginatedResult<AdminFundReleaseIssueItem>>;
    findAdminAwaitingCompletionIssues(
        page: number,
        pageSize: number,
        filters?: AdminAwaitingCompletionFilters
    ): Promise<PaginatedResult<AdminFundReleaseIssueItem>>;
    countReadyToReleaseIssues(): Promise<number>;
    countAwaitingCompletionIssues(): Promise<number>;
    countAwaitingCompletionBreakdown?(): Promise<{
        pendingPostponementCount: number;
        delayedWorkCount: number;
        missingScheduleCount: number;
    }>;
    findProviderSelectedIssuesWithProposal?(
        providerUserId: string
    ): Promise<ProviderGoalReachedIssueItem[]>;
    getAdminDashboardRawSummary?(serverNow?: Date): Promise<AdminDashboardRawSummary>;
    update(id: string, data: Partial<Issue>): Promise<Issue | null>;
    updateStatusIfEligible(
        id: string,
        newStatus: IssueStatus,
        allowedCurrentStatuses: IssueStatus[],
        rejectionReason?: string,
        serverNow?: Date
    ): Promise<Issue | null>;
    incrementRaisedAmount(
        issueId: string,
        amountPaise: number,
        session?: ClientSession,
        releaseReservedPaise?: number
    ): Promise<Issue | null>;
    reserveFunding(
        issueId: string,
        deltaPaise: number,
        session?: ClientSession
    ): Promise<Issue | null>;
    releaseReservedFunding(
        issueId: string,
        amountPaise: number,
        session?: ClientSession
    ): Promise<Issue | null>;
}
