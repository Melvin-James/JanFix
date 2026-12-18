import type { UploadedFile } from "../../../domain/entities/UploadedFile.ts";
import type { IssueLocation } from "../../../domain/entities/IssueLocation.ts";
import type { IssueVisibility } from "../../../domain/enums/IssueVisibility.ts";
import type { IssueStatus } from "../../../domain/enums/IssueStatus.ts";
import type { ProposalWindowStatus } from "../../../domain/enums/ProposalWindowStatus.ts";
import type { ProposalFundingType } from "../../../domain/enums/ProposalFundingType.ts";
import type { ExecutionStatus } from "../../../domain/enums/ExecutionStatus.ts";
import type {
    PostponementRequestStatus,
    ReviewStatus,
    ScheduleHistoryEventType,
    ScheduleSource,
} from "../../../domain/entities/Issue.ts";

export interface IssueFundingSnapshotDTO {
    fundingType: ProposalFundingType;
    providerBudgetPaise: number;
    providerBudgetRupees: number;
    platformFeeRatePercent: number;
    platformFeePaise: number;
    platformFeeRupees: number;
    fundingTargetPaise: number;
    fundingTargetRupees: number;
    amountRaisedPaise: number;
    amountRaisedRupees: number;
    operationalSupportPercent?: number | undefined;
    finalReleasePercent?: number | undefined;
    operationalSupportPaise?: number | undefined;
    operationalSupportRupees?: number | undefined;
    finalReleasePaise?: number | undefined;
    finalReleaseRupees?: number | undefined;
    operationalSupportReleasedAt?: string | undefined;
    finalReleaseCreditedAt?: string | undefined;
    selectedProposalId: string;
    selectedAt: string;
}

export interface PublicSelectedProposalDTO {
    id?: string | undefined;
    estimatedTeamSize: number;
    estimatedDurationHours: number;
    fundingType: ProposalFundingType;
    budgetItems: {
        id?: string | undefined;
        heading: string;
        amountPaise: number;
        amountRupees: number;
    }[];
    totalBudgetPaise: number;
    totalBudgetRupees: number;
    executionRoadmap: {
        id?: string | undefined;
        heading: string;
        description: string;
        startTime: string;
        endTime: string;
        order: number;
    }[];
    ngoDetails?: {
        requiresFunding: boolean;
        participationMode: string;
        expectedParticipants?: number | undefined;
        requiresCommunityChat: boolean;
    } | undefined;
    submittedAt: string;
}

export interface PublicProviderProfileDTO {
    id: string;
    fullName: string;
    providerType: string;
    organizationName?: string | undefined;
    bio?: string | undefined;
    profileImage?: string | undefined;
    logo?: string | undefined;
    teamSize?: number | undefined;
    communityPhotos?: string[] | undefined;
}

export interface IssueTimelineEventDTO {
    status: IssueStatus;
    title: string;
    description: string;
    timestamp?: string | undefined;
    isCompleted: boolean;
    isCurrent: boolean;
}

export interface WorkScheduleRoadmapItemDTO {
    id?: string | undefined;
    heading: string;
    description: string;
    startTime: string;
    endTime: string;
    order: number;
}

export interface WorkScheduleSnapshotDTO {
    version: number;
    scheduledStartAt: string;
    scheduledCompletionAt: string;
    scheduledDate: string;
    dateKey: string;
    timeOfDay: string;
    completionTimeOfDay: string;
    timezone: string;
    executionRoadmap: WorkScheduleRoadmapItemDTO[];
    source: ScheduleSource;
    setAt: string;
    proposalId?: string | undefined;
    postponementRequestId?: string | undefined;
}

export interface IssueScheduleHistoryItemDTO {
    id?: string | undefined;
    eventType: ScheduleHistoryEventType;
    scheduleVersion?: number | undefined;
    previousScheduledStartAt?: string | undefined;
    newScheduledStartAt?: string | undefined;
    newScheduledCompletionAt?: string | undefined;
    executionRoadmap?: WorkScheduleRoadmapItemDTO[] | undefined;
    occurredAt: string;
    actorRole: "PROVIDER" | "ADMIN" | "SYSTEM";
    publicNote?: string | undefined;
}

export interface CompletionReviewHistoryItemDTO {
    id?: string | undefined;
    status: ReviewStatus;
    description?: string | undefined;
    proofCount: number;
    submittedAt: string;
    submittedBy: string;
    reviewedBy?: string | undefined;
    reviewedAt?: string | undefined;
    rejectionReason?: string | undefined;
}

export interface IssuePostponementRequestDTO {
    requestId: string;
    requestedBy: string;
    requestedAt: string;
    referencedScheduleStartAt: string;
    reason: string;
    proofDocument: UploadedFile;
    previousExecutionStatus: ExecutionStatus;
    status: PostponementRequestStatus;
    reviewedBy?: string | undefined;
    reviewedAt?: string | undefined;
    adminDecisionMessage?: string | undefined;
}

export interface IssueExecutionDetailsDTO {
    expectedStartDate?: string | undefined;
    expectedStartDateSubmittedAt?: string | undefined;
    plannedAt?: string | undefined;
    executionStatus?: ExecutionStatus | undefined;
    originalSchedule?: WorkScheduleSnapshotDTO | undefined;
    activeSchedule?: WorkScheduleSnapshotDTO | undefined;
    scheduleHistory?: IssueScheduleHistoryItemDTO[] | undefined;
    activePostponementRequest?: IssuePostponementRequestDTO | undefined;
    postponementHistory?: IssuePostponementRequestDTO[] | undefined;
    actualStartedAt?: string | undefined;
    delayedDetectedAt?: string | undefined;
    hasMissingOrInvalidSchedule?: boolean | undefined;
    completionProofs?: UploadedFile[] | undefined;
    completionDescription?: string | undefined;
    completionSubmittedAt?: string | undefined;
    completionStatus?: "PENDING" | "APPROVED" | "REJECTED" | undefined;
    completionReviewedAt?: string | undefined;
    completionRejectionReason?: string | undefined;
    completionReviewHistory?: CompletionReviewHistoryItemDTO[] | undefined;
}

export interface IssueResponseDTO {
    id: string;
    createdBy: string;
    reporterName?: string | undefined;
    title: string;
    description: string;
    category: string;
    categoryName?: string | undefined;
    images: UploadedFile[];
    visibility: IssueVisibility;
    location: IssueLocation;
    status: IssueStatus;
    isReviewEligible?: boolean | undefined;
    reviewEligibleAt?: string | undefined;
    rejectionReason?: string | undefined;
    proposalOpenedAt?: Date | undefined;
    proposalDeadlineAt?: Date | undefined;
    proposalWindowStatus?: ProposalWindowStatus | undefined;
    selectedProposalId?: string | undefined;
    proposalSelectedAt?: Date | undefined;
    fundingSnapshot?: IssueFundingSnapshotDTO | undefined;
    executionDetails?: IssueExecutionDetailsDTO | undefined;
    goalReachedAt?: string | undefined;
    selectedProposal?: PublicSelectedProposalDTO | undefined;
    selectedProvider?: PublicProviderProfileDTO | undefined;
    timelineEvents?: IssueTimelineEventDTO[] | undefined;
    isCommunityIssue?: boolean | undefined;
    communityParticipantCount?: number | undefined;
    upvoteCount?: number | undefined;
    hasUpvoted?: boolean | undefined;
    createdAt?: Date | undefined;
    updatedAt?: Date | undefined;
}
