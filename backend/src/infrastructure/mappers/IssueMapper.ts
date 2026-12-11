import type { Document } from "mongoose";
import type { Issue } from "../../domain/entities/Issue.ts";
import type { IssueDocument } from "../models/IssueModel.ts";
import { IssueStatus } from "../../domain/enums/IssueStatus.ts";
import { ProposalWindowStatus } from "../../domain/enums/ProposalWindowStatus.ts";
import { PROPOSAL_SUBMISSION_WINDOW_MS } from "../../shared/constants/proposal.constants.ts";

export class IssueMapper {
    static toEntity(doc: Document): Issue {
        const document = doc as IssueDocument;
        const rawCategory = (document as unknown as { category?: { _id?: unknown; name?: string } | { toString(): string } }).category;
        const categoryId = rawCategory && typeof rawCategory === "object" && "_id" in rawCategory && rawCategory._id
            ? String(rawCategory._id)
            : rawCategory
            ? rawCategory.toString()
            : "";
        const categoryName = rawCategory && typeof rawCategory === "object" && "name" in rawCategory && typeof rawCategory.name === "string"
            ? rawCategory.name
            : undefined;

        const rawCreatedBy = (document as unknown as { createdBy?: { _id?: unknown; fullName?: string } | { toString(): string } }).createdBy;
        const createdById = rawCreatedBy && typeof rawCreatedBy === "object" && "_id" in rawCreatedBy && rawCreatedBy._id
            ? String(rawCreatedBy._id)
            : rawCreatedBy
            ? rawCreatedBy.toString()
            : "";
        const reporterName = rawCreatedBy && typeof rawCreatedBy === "object" && "fullName" in rawCreatedBy && typeof rawCreatedBy.fullName === "string"
            ? rawCreatedBy.fullName
            : undefined;

        const baseTimestamp = document.updatedAt || document.createdAt || new Date();
        const proposalOpenedAt = document.proposalOpenedAt || (document.status === IssueStatus.VERIFIED ? baseTimestamp : undefined);
        const proposalDeadlineAt = document.proposalDeadlineAt || (document.status === IssueStatus.VERIFIED ? new Date(baseTimestamp.getTime() + PROPOSAL_SUBMISSION_WINDOW_MS) : undefined);
        const proposalWindowStatus = document.proposalWindowStatus || (
            document.status === IssueStatus.VERIFIED
                ? (proposalDeadlineAt && new Date() >= proposalDeadlineAt ? ProposalWindowStatus.CLOSED : ProposalWindowStatus.OPEN)
                : undefined
        );

        return {
            id: document._id.toString(),
            createdBy: createdById,
            reporterName,
            title: document.title,
            description: document.description,
            category: categoryId,
            categoryName,
            images: document.images || [],
            visibility: document.visibility,
            location: document.location,
            status: document.status,
            rejectionReason: document.rejectionReason,
            proposalOpenedAt,
            proposalDeadlineAt,
            proposalWindowStatus,
            selectedProposalId: document.selectedProposalId ? document.selectedProposalId.toString() : undefined,
            proposalSelectedAt: document.proposalSelectedAt,
            fundingSnapshot: document.fundingSnapshot
                ? {
                    fundingType: document.fundingSnapshot.fundingType,
                    providerBudgetPaise: document.fundingSnapshot.providerBudgetPaise,
                    platformFeeRatePercent: document.fundingSnapshot.platformFeeRatePercent,
                    platformFeePaise: document.fundingSnapshot.platformFeePaise,
                    fundingTargetPaise: document.fundingSnapshot.fundingTargetPaise,
                    amountRaisedPaise: document.fundingSnapshot.amountRaisedPaise,
                    reservedAmountPaise: document.fundingSnapshot.reservedAmountPaise ?? 0,
                    operationalSupportPercent: document.fundingSnapshot.operationalSupportPercent ?? 20,
                    finalReleasePercent: document.fundingSnapshot.finalReleasePercent ?? 80,
                    operationalSupportPaise: document.fundingSnapshot.operationalSupportPaise ?? 0,
                    finalReleasePaise: document.fundingSnapshot.finalReleasePaise ?? 0,
                    operationalSupportReleasedAt: document.fundingSnapshot.operationalSupportReleasedAt ?? undefined,
                    operationalSupportReleasedBy: document.fundingSnapshot.operationalSupportReleasedBy?.toString() ?? undefined,
                    finalReleaseCreditedAt: document.fundingSnapshot.finalReleaseCreditedAt ?? undefined,
                    finalReleaseCreditedBy: document.fundingSnapshot.finalReleaseCreditedBy?.toString() ?? undefined,
                    selectedProposalId: document.fundingSnapshot.selectedProposalId.toString(),
                    selectedAt: document.fundingSnapshot.selectedAt,
                }
                : undefined,
            permissionReview: document.permissionReview
                ? {
                    authorityName: document.permissionReview.authorityName,
                    referenceNumber: document.permissionReview.referenceNumber ?? undefined,
                    issueDate: document.permissionReview.issueDate ?? undefined,
                    document: {
                        url: document.permissionReview.document.url,
                        key: document.permissionReview.document.key,
                        mimeType: document.permissionReview.document.mimeType,
                        size: document.permissionReview.document.size,
                        originalName: document.permissionReview.document.originalName,
                    },
                    submittedAt: document.permissionReview.submittedAt,
                    status: document.permissionReview.status,
                    reviewedBy: document.permissionReview.reviewedBy?.toString() ?? undefined,
                    reviewedAt: document.permissionReview.reviewedAt ?? undefined,
                    rejectionReason: document.permissionReview.rejectionReason ?? undefined,
                }
                : undefined,
            executionDetails: document.executionDetails
                ? {
                    expectedStartDate: document.executionDetails.expectedStartDate ?? undefined,
                    expectedStartDateSubmittedAt: document.executionDetails.expectedStartDateSubmittedAt ?? undefined,
                    plannedAt: document.executionDetails.plannedAt ?? undefined,
                    completionProofs: document.executionDetails.completionProofs?.map((img) => ({
                        url: img.url,
                        key: img.key,
                        mimeType: img.mimeType,
                        size: img.size,
                        originalName: img.originalName,
                    })),
                    completionSubmittedAt: document.executionDetails.completionSubmittedAt ?? undefined,
                    completionStatus: document.executionDetails.completionStatus ?? undefined,
                    completionReviewedBy: document.executionDetails.completionReviewedBy?.toString() ?? undefined,
                    completionReviewedAt: document.executionDetails.completionReviewedAt ?? undefined,
                    completionRejectionReason: document.executionDetails.completionRejectionReason ?? undefined,
                }
                : undefined,
            permissionApprovedAt: document.permissionApprovedAt ?? undefined,
            goalReachedAt: document.goalReachedAt ?? undefined,
            resolvedAt: document.resolvedAt ?? undefined,
            isCommunityIssue: Boolean(document.isCommunityIssue),
            communityParticipantCount: typeof document.communityParticipantCount === "number" ? document.communityParticipantCount : 0,
            createdAt: document.createdAt,
            updatedAt: document.updatedAt,
        };
    }
}
