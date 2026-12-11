import type { UploadedFile } from "./UploadedFile.ts";
import type { IssueLocation } from "./IssueLocation.ts";
import type { IssueVisibility } from "../enums/IssueVisibility.ts";
import type { IssueStatus } from "../enums/IssueStatus.ts";
import type { ProposalWindowStatus } from "../enums/ProposalWindowStatus.ts";
import type { ProposalFundingType } from "../enums/ProposalFundingType.ts";

export type ReviewStatus = "PENDING" | "APPROVED" | "REJECTED";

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
    completionProofs?: UploadedFile[] | undefined;
    completionSubmittedAt?: Date | undefined;
    completionStatus?: ReviewStatus | undefined;
    completionReviewedBy?: string | undefined;
    completionReviewedAt?: Date | undefined;
    completionRejectionReason?: string | undefined;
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
