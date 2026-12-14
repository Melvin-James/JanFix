import type { UploadedFile } from "./UploadedFile.ts";
import type { IssueLocation } from "./IssueLocation.ts";
import type { ExecutionRoadmapItem } from "./Proposal.ts";
import type { IssueVisibility } from "../enums/IssueVisibility.ts";
import type { IssueStatus } from "../enums/IssueStatus.ts";
import type { ProposalWindowStatus } from "../enums/ProposalWindowStatus.ts";
import type { ProposalFundingType } from "../enums/ProposalFundingType.ts";
import type { ExecutionStatus } from "../enums/ExecutionStatus.ts";

export type ReviewStatus = "PENDING" | "APPROVED" | "REJECTED";
export type PostponementRequestStatus = "PENDING" | "APPROVED" | "REJECTED";
export type ScheduleSource = "ORIGINAL_PROPOSAL" | "PROPOSAL" | "PROVIDER_RESCHEDULE";
export type ScheduleHistoryEventType =
    | "INITIAL_RELEASE"
    | "POSTPONEMENT_REQUESTED"
    | "POSTPONEMENT_APPROVED"
    | "POSTPONEMENT_REJECTED"
    | "RESCHEDULED"
    | "MARKED_DELAYED"
    | "WORK_STARTED"
    | "COMPLETION_SUBMITTED"
    | "COMPLETION_APPROVED"
    | "COMPLETION_REJECTED";

export interface WorkScheduleSnapshot {
    version: number;
    scheduledStartAt: Date;
    scheduledCompletionAt: Date;
    scheduledDate: string; // "YYYY-MM-DD" in Asia/Kolkata
    dateKey: string;       // Alias preserved for backward compatibility
    timeOfDay: string;     // First item startTime "HH:mm"
    completionTimeOfDay: string; // Last item endTime "HH:mm"
    timezone: string;
    executionRoadmap: ExecutionRoadmapItem[];
    source: ScheduleSource;
    setAt: Date;
    setBy?: string | undefined;
    proposalId?: string | undefined;
    postponementRequestId?: string | undefined;
}

export interface IssueScheduleHistoryEntry {
    id?: string | undefined;
    eventType: ScheduleHistoryEventType;
    scheduleVersion?: number | undefined;
    previousScheduledStartAt?: Date | undefined;
    newScheduledStartAt?: Date | undefined;
    newScheduledCompletionAt?: Date | undefined;
    executionRoadmap?: ExecutionRoadmapItem[] | undefined;
    occurredAt: Date;
    actorId?: string | undefined;
    actorRole: "PROVIDER" | "ADMIN" | "SYSTEM";
    publicNote?: string | undefined;
}

export interface CompletionReviewHistoryEntry {
    id?: string | undefined;
    status: ReviewStatus;
    description?: string | undefined;
    proofCount: number;
    submittedAt: Date;
    submittedBy: string;
    reviewedBy?: string | undefined;
    reviewedAt?: Date | undefined;
    rejectionReason?: string | undefined;
}

export interface IssuePostponementRequest {
    requestId: string;
    requestedBy: string;
    requestedAt: Date;
    referencedScheduleStartAt: Date;
    reason: string;
    proofDocument: UploadedFile;
    previousExecutionStatus: ExecutionStatus;
    status: PostponementRequestStatus;
    reviewedBy?: string | undefined;
    reviewedAt?: Date | undefined;
    adminDecisionMessage?: string | undefined;
}

export interface IssuePermissionReview {
    authorityName: string;
    referenceNumber?: string | undefined;
    issueDate?: Date | undefined;
    document: UploadedFile;
    submittedAt: Date;
    status: ReviewStatus;
    reviewedBy?: string | undefined;
    reviewedAt?: Date | undefined;
    rejectionReason?: string | undefined;
}

export interface IssueExecutionDetails {
    expectedStartDate?: Date | undefined;
    expectedStartDateSubmittedAt?: Date | undefined;
    plannedAt?: Date | undefined;
    executionStatus?: ExecutionStatus | undefined;
    originalSchedule?: WorkScheduleSnapshot | undefined;
    activeSchedule?: WorkScheduleSnapshot | undefined;
    scheduleHistory?: IssueScheduleHistoryEntry[] | undefined;
    activePostponementRequest?: IssuePostponementRequest | undefined;
    postponementHistory?: IssuePostponementRequest[] | undefined;
    actualStartedAt?: Date | undefined;
    actualStartedBy?: string | undefined;
    delayedDetectedAt?: Date | undefined;
    completionProofs?: UploadedFile[] | undefined;
    completionDescription?: string | undefined;
    completionSubmittedAt?: Date | undefined;
    completionStatus?: ReviewStatus | undefined;
    completionReviewedBy?: string | undefined;
    completionReviewedAt?: Date | undefined;
    completionRejectionReason?: string | undefined;
    completionReviewHistory?: CompletionReviewHistoryEntry[] | undefined;
}

export interface IssueFundingSnapshot {
    fundingType: ProposalFundingType;
    providerBudgetPaise: number;
    platformFeeRatePercent: number;
    platformFeePaise: number;
    fundingTargetPaise: number;
    amountRaisedPaise: number;
    reservedAmountPaise?: number;
    operationalSupportPercent?: number;
    finalReleasePercent?: number;
    operationalSupportPaise?: number;
    finalReleasePaise?: number;
    operationalSupportReleasedAt?: Date | undefined;
    operationalSupportReleasedBy?: string | undefined;
    finalReleaseCreditedAt?: Date | undefined;
    finalReleaseCreditedBy?: string | undefined;
    selectedProposalId: string;
    selectedAt: Date;
}

export interface Issue {
    id?: string;
    createdBy: string;
    reporterName?: string | undefined;
    title: string;
    description: string;
    category: string; // Category ID
    categoryName?: string | undefined;
    images: UploadedFile[];
    visibility: IssueVisibility;
    location: IssueLocation;
    status: IssueStatus;
    rejectionReason?: string | undefined;
    proposalOpenedAt?: Date | undefined;
    proposalDeadlineAt?: Date | undefined;
    proposalWindowStatus?: ProposalWindowStatus | undefined;
    selectedProposalId?: string | undefined;
    proposalSelectedAt?: Date | undefined;
    fundingSnapshot?: IssueFundingSnapshot | undefined;
    permissionReview?: IssuePermissionReview | undefined;
    executionDetails?: IssueExecutionDetails | undefined;
    permissionApprovedAt?: Date | undefined;
    goalReachedAt?: Date | undefined;
    resolvedAt?: Date | undefined;
    isCommunityIssue?: boolean | undefined;
    communityParticipantCount?: number | undefined;
    createdAt?: Date;
    updatedAt?: Date;
}
