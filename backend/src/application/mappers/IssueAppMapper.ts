import type {
    Issue,
    IssuePostponementRequest,
    WorkScheduleSnapshot,
} from "../../domain/entities/Issue.ts";
import { IssueStatus } from "../../domain/enums/IssueStatus.ts";
import { ProposalFundingType } from "../../domain/enums/ProposalFundingType.ts";
import {
    getEffectiveExecutionStatus,
    hasValidActiveSchedule,
} from "../../shared/utils/workSchedule.ts";
import type {
    CompletionReviewHistoryItemDTO,
    IssuePostponementRequestDTO,
    IssueResponseDTO,
    WorkScheduleSnapshotDTO,
} from "../dto/issue/IssueResponseDTO.ts";

export interface IssueAppMapperOptions {
    includeRejectionReason?: boolean;
    includePrivateExecutionData?: boolean;
}

function toIsoString(val: Date | string | undefined): string | undefined {
    if (!val) return undefined;
    return val instanceof Date ? val.toISOString() : String(val);
}

function mapScheduleDTO(
    snap?: WorkScheduleSnapshot
): WorkScheduleSnapshotDTO | undefined {
    if (!snap) return undefined;
    return {
        version: snap.version ?? 1,
        scheduledStartAt: toIsoString(snap.scheduledStartAt) ?? "",
        scheduledCompletionAt:
            toIsoString(snap.scheduledCompletionAt) ??
            toIsoString(snap.scheduledStartAt) ??
            "",
        scheduledDate: snap.scheduledDate || snap.dateKey,
        dateKey: snap.dateKey,
        timeOfDay: snap.timeOfDay,
        completionTimeOfDay: snap.completionTimeOfDay || snap.timeOfDay,
        timezone: snap.timezone,
        executionRoadmap: snap.executionRoadmap ?? [],
        source: snap.source,
        setAt: toIsoString(snap.setAt) ?? "",
        proposalId: snap.proposalId,
        postponementRequestId: snap.postponementRequestId,
    };
}

function mapCompletionReviewHistoryDTO(
    entries?: Issue["executionDetails"] extends infer T
        ? T extends { completionReviewHistory?: infer H }
            ? H
            : never
        : never
): CompletionReviewHistoryItemDTO[] | undefined {
    if (!entries?.length) return undefined;
    return entries.map((entry) => ({
        id: entry.id,
        status: entry.status,
        description: entry.description,
        proofCount: entry.proofCount,
        submittedAt: toIsoString(entry.submittedAt) ?? "",
        submittedBy: entry.submittedBy,
        reviewedBy: entry.reviewedBy,
        reviewedAt: toIsoString(entry.reviewedAt),
        rejectionReason: entry.rejectionReason,
    }));
}

function mapPostponementDTO(
    req?: IssuePostponementRequest
): IssuePostponementRequestDTO | undefined {
    if (!req) return undefined;
    return {
        requestId: req.requestId,
        requestedBy: req.requestedBy,
        requestedAt: toIsoString(req.requestedAt) ?? "",
        referencedScheduleStartAt: toIsoString(req.referencedScheduleStartAt) ?? "",
        reason: req.reason,
        proofDocument: req.proofDocument,
        previousExecutionStatus: req.previousExecutionStatus,
        status: req.status,
        reviewedBy: req.reviewedBy,
        reviewedAt: toIsoString(req.reviewedAt),
        adminDecisionMessage: req.adminDecisionMessage,
    };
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
                    expectedStartDate: toIsoString(issue.executionDetails.expectedStartDate),
                    expectedStartDateSubmittedAt: toIsoString(
                        issue.executionDetails.expectedStartDateSubmittedAt
                    ),
                    plannedAt: toIsoString(issue.executionDetails.plannedAt),
                    executionStatus:
                        issue.status === IssueStatus.RESOLVED
                            ? undefined
                            : getEffectiveExecutionStatus(issue),
                    originalSchedule: mapScheduleDTO(issue.executionDetails.originalSchedule),
                    activeSchedule: mapScheduleDTO(issue.executionDetails.activeSchedule),
                    scheduleHistory: issue.executionDetails.scheduleHistory?.map((entry) => ({
                        id: entry.id,
                        eventType: entry.eventType,
                        scheduleVersion: entry.scheduleVersion,
                        previousScheduledStartAt: toIsoString(entry.previousScheduledStartAt),
                        newScheduledStartAt: toIsoString(entry.newScheduledStartAt),
                        newScheduledCompletionAt: toIsoString(entry.newScheduledCompletionAt),
                        executionRoadmap: entry.executionRoadmap,
                        occurredAt: toIsoString(entry.occurredAt) ?? "",
                        actorRole: entry.actorRole,
                        publicNote: entry.publicNote,
                    })),
                    ...(options?.includePrivateExecutionData
                        ? {
                            activePostponementRequest: mapPostponementDTO(
                                issue.executionDetails.activePostponementRequest
                            ),
                            postponementHistory: issue.executionDetails.postponementHistory
                                ?.map((entry) => mapPostponementDTO(entry))
                                .filter((entry): entry is IssuePostponementRequestDTO => Boolean(entry)),
                            completionReviewHistory: mapCompletionReviewHistoryDTO(
                                issue.executionDetails.completionReviewHistory
                            ),
                        }
                        : {}),
                    actualStartedAt: toIsoString(issue.executionDetails.actualStartedAt),
                    delayedDetectedAt: toIsoString(issue.executionDetails.delayedDetectedAt),
                    hasMissingOrInvalidSchedule:
                        issue.status === IssueStatus.PLANNED &&
                        issue.fundingSnapshot?.fundingType === ProposalFundingType.COMMUNITY_FUNDING &&
                        Boolean(issue.fundingSnapshot?.operationalSupportReleasedAt) &&
                        !hasValidActiveSchedule(issue.executionDetails),
                    completionProofs: issue.executionDetails.completionProofs,
                    completionDescription: issue.executionDetails.completionDescription,
                    completionSubmittedAt: toIsoString(issue.executionDetails.completionSubmittedAt),
                    completionStatus: issue.executionDetails.completionStatus,
                    completionReviewedAt: toIsoString(issue.executionDetails.completionReviewedAt),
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
