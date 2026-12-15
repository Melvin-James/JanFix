import type { IssueStatus } from "../../../domain/enums/IssueStatus.ts";
import type { IssueVisibility } from "../../../domain/enums/IssueVisibility.ts";
import type { ExecutionStatus } from "../../../domain/enums/ExecutionStatus.ts";
import type { ProposalFundingType } from "../../../domain/enums/ProposalFundingType.ts";
import type { ProposalWindowStatus } from "../../../domain/enums/ProposalWindowStatus.ts";
import type { NotificationType } from "../../../domain/enums/NotificationType.ts";
import type {
    IssueExecutionDetailsDTO,
    PublicSelectedProposalDTO,
} from "../issue/IssueResponseDTO.ts";
import type { IssueLocation } from "../../../domain/entities/IssueLocation.ts";
import type { UploadedFile } from "../../../domain/entities/UploadedFile.ts";
import type { WalletTransactionType, WalletTransactionStatus } from "../../../domain/entities/ProviderWallet.ts";

export type ProviderPriorityActionType =
    | "DELAYED_WORK"
    | "START_WORK_REQUIRED"
    | "RESCHEDULE_REQUIRED"
    | "COMPLETION_PROOF_REQUIRED"
    | "COMPLETION_PROOF_UPDATE"
    | "EXPECTED_START_DATE_REQUIRED"
    | "NOC_REQUIRED";

export type ProviderWorkBucketKey =
    | "ACTION_REQUIRED"
    | "UPCOMING_SCHEDULED"
    | "RESCHEDULED"
    | "ONGOING"
    | "POSTPONEMENT_REQUESTED"
    | "AWAITING_COMPLETION_REVIEW"
    | "AWAITING_ADMIN_OTHER"
    | "NGO_OWN_FUNDED_PLANNED"
    | "FUNDRAISING"
    | "COMPLETED";

export interface ProviderActionEligibilityDTO {
    canStartWork: boolean;
    canRequestPostponement: boolean;
    canReschedule: boolean;
    canSubmitCompletion: boolean;
    canSubmitExpectedStartDate: boolean;
    canManageNoc: boolean;
}

export interface ProviderDashboardWorkItemDTO {
    id: string;
    title: string;
    description: string;
    category: string;
    categoryName?: string | undefined;
    location: IssueLocation;
    images: UploadedFile[];
    visibility: IssueVisibility;
    isCommunityIssue: boolean;
    status: IssueStatus;
    fundingType?: ProposalFundingType | undefined;
    createdBy: string;
    createdAt?: Date | undefined;
    updatedAt?: Date | undefined;
    goalReachedAt?: string | undefined;
    permissionReview?: {
        authorityName: string;
        status: "PENDING" | "APPROVED" | "REJECTED";
        submittedAt: string;
        rejectionReason?: string | undefined;
    } | undefined;
    executionDetails?: IssueExecutionDetailsDTO | undefined;
    selectedProposal?: PublicSelectedProposalDTO | undefined;
    scheduledStartAt?: string | undefined;
    scheduledCompletionAt?: string | undefined;
    activeScheduleVersion?: number | undefined;
    priorityRank?: number | undefined;
    priorityActionType?: ProviderPriorityActionType | undefined;
    nextActionLabel?: string | undefined;
    workBucket: ProviderWorkBucketKey;
    actionEligibility: ProviderActionEligibilityDTO;
    hasOverdueStart?: boolean | undefined;
    linkTo: string;
}

export interface ProviderDashboardOpportunityDTO {
    id: string;
    title: string;
    description: string;
    category: string;
    categoryName?: string | undefined;
    location: IssueLocation;
    visibility: IssueVisibility;
    status: IssueStatus;
    proposalWindowStatus?: ProposalWindowStatus | undefined;
    proposalDeadlineAt?: string | undefined;
    isCommunityIssue: boolean;
    hasSubmittedProposal: boolean;
    proposalCount: number;
    images: UploadedFile[];
    createdAt: string;
}

export interface ProviderDashboardActivityDTO {
    id: string;
    type: NotificationType;
    title: string;
    message: string;
    issueId?: string | undefined;
    proposalId?: string | undefined;
    metadata?: Record<string, unknown> | undefined;
    isRead: boolean;
    createdAt: string;
}

export interface ProviderDashboardRecentTransactionDTO {
    id: string;
    issueId: string;
    issueTitle: string;
    type: WalletTransactionType;
    amountPaise: number;
    status: WalletTransactionStatus;
    description: string;
    createdAt: string;
}

export interface ProviderDashboardFinancialSummaryDTO {
    walletBalancePaise: number;
    totalCreditedPaise: number;
    completedWalletTransactionsCount: number;
    expectedRemainingReleasesPaise: number;
    expectedOperationalSupportPaise: number;
    expectedCompletionReleasePaise: number;
    isReconciled: boolean;
    reconciliationWarnings: string[];
    recentTransactions: ProviderDashboardRecentTransactionDTO[];
    disclaimer: string;
}

export interface ProviderDashboardKpisDTO {
    actionRequiredCount: number;
    upcomingScheduledCount: number;
    ongoingWorkCount: number;
    awaitingAdminDecisionCount: number;
    walletBalancePaise: number;
    completedWalletTransactionsCount: number;
}

export interface ProviderDashboardDTO {
    serverNow: string;
    providerDisplayName: string;
    kpis: ProviderDashboardKpisDTO;
    actionRequiredItems: ProviderDashboardWorkItemDTO[];
    workBuckets: {
        upcomingScheduled: ProviderDashboardWorkItemDTO[];
        rescheduled: ProviderDashboardWorkItemDTO[];
        ongoing: ProviderDashboardWorkItemDTO[];
        postponementRequested: ProviderDashboardWorkItemDTO[];
        awaitingCompletionReview: ProviderDashboardWorkItemDTO[];
        awaitingAdminOther: ProviderDashboardWorkItemDTO[];
        ngoOwnFundedPlanned: ProviderDashboardWorkItemDTO[];
    };
    opportunities: ProviderDashboardOpportunityDTO[];
    recentActivity: ProviderDashboardActivityDTO[];
    financialSummary: ProviderDashboardFinancialSummaryDTO;
}

export type { ExecutionStatus };
