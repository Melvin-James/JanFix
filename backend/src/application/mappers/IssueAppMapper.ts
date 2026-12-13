import type { Issue } from "../../domain/entities/Issue.ts";
import type { IssueResponseDTO } from "../dto/issue/IssueResponseDTO.ts";

export interface IssueAppMapperOptions {
    includeRejectionReason?: boolean;
}

export class IssueAppMapper {
    static toResponse(issue: Issue, options?: IssueAppMapperOptions): IssueResponseDTO {
        return {
            id: issue.id || "",
            createdBy: issue.createdBy,
            reporterName: issue.reporterName,
            title: issue.title,
            description: issue.description,
            category: issue.category,
            categoryName: issue.categoryName,
            images: issue.images || [],
            visibility: issue.visibility,
            location: issue.location,
            status: issue.status,
            proposalOpenedAt: issue.proposalOpenedAt,
            proposalDeadlineAt: issue.proposalDeadlineAt,
            proposalWindowStatus: issue.proposalWindowStatus,
            selectedProposalId: issue.selectedProposalId,
            proposalSelectedAt: issue.proposalSelectedAt,
            fundingSnapshot: issue.fundingSnapshot
                ? {
                    fundingType: issue.fundingSnapshot.fundingType,
                    providerBudgetPaise: issue.fundingSnapshot.providerBudgetPaise,
                    providerBudgetRupees: issue.fundingSnapshot.providerBudgetPaise / 100,
                    platformFeeRatePercent: issue.fundingSnapshot.platformFeeRatePercent,
                    platformFeePaise: issue.fundingSnapshot.platformFeePaise,
                    platformFeeRupees: issue.fundingSnapshot.platformFeePaise / 100,
                    fundingTargetPaise: issue.fundingSnapshot.fundingTargetPaise,
                    fundingTargetRupees: issue.fundingSnapshot.fundingTargetPaise / 100,
                    amountRaisedPaise: issue.fundingSnapshot.amountRaisedPaise,
                    amountRaisedRupees: issue.fundingSnapshot.amountRaisedPaise / 100,
                    operationalSupportPercent: issue.fundingSnapshot.operationalSupportPercent,
                    finalReleasePercent: issue.fundingSnapshot.finalReleasePercent,
                    operationalSupportPaise: issue.fundingSnapshot.operationalSupportPaise,
                    operationalSupportRupees:
                        issue.fundingSnapshot.operationalSupportPaise !== undefined
                            ? issue.fundingSnapshot.operationalSupportPaise / 100
                            : undefined,
                    finalReleasePaise: issue.fundingSnapshot.finalReleasePaise,
                    finalReleaseRupees:
                        issue.fundingSnapshot.finalReleasePaise !== undefined
                            ? issue.fundingSnapshot.finalReleasePaise / 100
                            : undefined,
                    operationalSupportReleasedAt: issue.fundingSnapshot.operationalSupportReleasedAt?.toISOString(),
                    finalReleaseCreditedAt: issue.fundingSnapshot.finalReleaseCreditedAt?.toISOString(),
                    selectedProposalId: issue.fundingSnapshot.selectedProposalId,
                    selectedAt: issue.fundingSnapshot.selectedAt instanceof Date
                        ? issue.fundingSnapshot.selectedAt.toISOString()
                        : String(issue.fundingSnapshot.selectedAt),
                }
                : undefined,
            executionDetails: issue.executionDetails
                ? {
                    expectedStartDate: issue.executionDetails.expectedStartDate
                        ? issue.executionDetails.expectedStartDate instanceof Date
                            ? issue.executionDetails.expectedStartDate.toISOString()
                            : String(issue.executionDetails.expectedStartDate)
                        : undefined,
                    expectedStartDateSubmittedAt: issue.executionDetails.expectedStartDateSubmittedAt
                        ? issue.executionDetails.expectedStartDateSubmittedAt instanceof Date
                            ? issue.executionDetails.expectedStartDateSubmittedAt.toISOString()
                            : String(issue.executionDetails.expectedStartDateSubmittedAt)
                        : undefined,
                    plannedAt: issue.executionDetails.plannedAt
                        ? issue.executionDetails.plannedAt instanceof Date
                            ? issue.executionDetails.plannedAt.toISOString()
                            : String(issue.executionDetails.plannedAt)
                        : undefined,
                    completionProofs: issue.executionDetails.completionProofs,
                    completionSubmittedAt: issue.executionDetails.completionSubmittedAt
                        ? issue.executionDetails.completionSubmittedAt instanceof Date
                            ? issue.executionDetails.completionSubmittedAt.toISOString()
                            : String(issue.executionDetails.completionSubmittedAt)
                        : undefined,
                    completionStatus: issue.executionDetails.completionStatus,
                    completionReviewedAt: issue.executionDetails.completionReviewedAt
                        ? issue.executionDetails.completionReviewedAt instanceof Date
                            ? issue.executionDetails.completionReviewedAt.toISOString()
                            : String(issue.executionDetails.completionReviewedAt)
                        : undefined,
                    completionRejectionReason: issue.executionDetails.completionRejectionReason,
                }
                : undefined,
            goalReachedAt: issue.goalReachedAt
                ? issue.goalReachedAt instanceof Date
                    ? issue.goalReachedAt.toISOString()
                    : String(issue.goalReachedAt)
                : undefined,
            isCommunityIssue: Boolean(issue.isCommunityIssue),
            communityParticipantCount: issue.communityParticipantCount ?? 0,
            createdAt: issue.createdAt,
            updatedAt: issue.updatedAt,
            ...(options?.includeRejectionReason && issue.rejectionReason
                ? { rejectionReason: issue.rejectionReason }
                : {}),
        };
    }
}
