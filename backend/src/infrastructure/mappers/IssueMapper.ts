import type { Document } from "mongoose";
import type {
    CompletionReviewHistoryEntry,
    Issue,
    IssuePostponementRequest,
    WorkScheduleSnapshot,
} from "../../domain/entities/Issue.ts";
import type {
    CompletionReviewHistoryEntrySubdocument,
    IssueDocument,
    IssuePostponementRequestSubdocument,
    WorkScheduleRoadmapItemSubdocument,
    WorkScheduleSnapshotSubdocument,
} from "../models/IssueModel.ts";
import { IssueStatus } from "../../domain/enums/IssueStatus.ts";
import { ProposalWindowStatus } from "../../domain/enums/ProposalWindowStatus.ts";
import { PROPOSAL_SUBMISSION_WINDOW_MS } from "../../shared/constants/proposal.constants.ts";

function mapRoadmapItems(items?: WorkScheduleRoadmapItemSubdocument[]) {
    if (!items || !items.length) return [];
    return items.map((item) => ({
        id: item._id ? item._id.toString() : undefined,
        heading: item.heading,
        description: item.description,
        startTime: item.startTime,
        endTime: item.endTime,
        order: item.order,
    }));
}

function mapScheduleSnapshot(
    snap?: WorkScheduleSnapshotSubdocument
): WorkScheduleSnapshot | undefined {
    if (!snap) return undefined;
    const roadmap = mapRoadmapItems(snap.executionRoadmap);
    const firstItem = roadmap[0];
    const lastItem = roadmap[roadmap.length - 1];
    return {
        version: typeof snap.version === "number" ? snap.version : 1,
        scheduledStartAt: snap.scheduledStartAt,
        scheduledCompletionAt: snap.scheduledCompletionAt ?? snap.scheduledStartAt,
        scheduledDate: snap.scheduledDate || snap.dateKey,
        dateKey: snap.dateKey,
        timeOfDay: snap.timeOfDay || firstItem?.startTime || "",
        completionTimeOfDay: snap.completionTimeOfDay || lastItem?.endTime || snap.timeOfDay || "",
        timezone: snap.timezone,
        executionRoadmap: roadmap,
        source: snap.source,
        setAt: snap.setAt,
        setBy: snap.setBy ? snap.setBy.toString() : undefined,
        proposalId: snap.proposalId ? snap.proposalId.toString() : undefined,
        postponementRequestId: snap.postponementRequestId ?? undefined,
    };
}

function mapCompletionReviewEntry(
    entry: CompletionReviewHistoryEntrySubdocument
): CompletionReviewHistoryEntry {
    return {
        id: entry._id ? entry._id.toString() : undefined,
        status: entry.status,
        description: entry.description ?? undefined,
        proofCount: entry.proofCount,
        submittedAt: entry.submittedAt,
        submittedBy: entry.submittedBy.toString(),
        reviewedBy: entry.reviewedBy ? entry.reviewedBy.toString() : undefined,
        reviewedAt: entry.reviewedAt ?? undefined,
        rejectionReason: entry.rejectionReason ?? undefined,
    };
}

function mapPostponementRequest(
    req?: IssuePostponementRequestSubdocument
): IssuePostponementRequest | undefined {
    if (!req) return undefined;
    return {
        requestId: req.requestId,
        requestedBy: req.requestedBy.toString(),
        requestedAt: req.requestedAt,
        referencedScheduleStartAt: req.referencedScheduleStartAt,
        reason: req.reason,
        proofDocument: {
            url: req.proofDocument.url,
            key: req.proofDocument.key,
            mimeType: req.proofDocument.mimeType,
            size: req.proofDocument.size,
            originalName: req.proofDocument.originalName,
        },
        previousExecutionStatus: req.previousExecutionStatus,
        status: req.status,
        reviewedBy: req.reviewedBy ? req.reviewedBy.toString() : undefined,
        reviewedAt: req.reviewedAt ?? undefined,
        adminDecisionMessage: req.adminDecisionMessage ?? undefined,
    };
}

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
                    executionStatus: document.executionDetails.executionStatus ?? undefined,
                    originalSchedule: mapScheduleSnapshot(document.executionDetails.originalSchedule),
                    activeSchedule: mapScheduleSnapshot(document.executionDetails.activeSchedule),
                    scheduleHistory: document.executionDetails.scheduleHistory?.map((entry) => ({
                        id: entry._id ? entry._id.toString() : undefined,
                        eventType: entry.eventType,
                        scheduleVersion: entry.scheduleVersion ?? undefined,
                        previousScheduledStartAt: entry.previousScheduledStartAt ?? undefined,
                        newScheduledStartAt: entry.newScheduledStartAt ?? undefined,
                        newScheduledCompletionAt: entry.newScheduledCompletionAt ?? undefined,
                        executionRoadmap: entry.executionRoadmap?.length
                            ? mapRoadmapItems(entry.executionRoadmap)
                            : undefined,
                        occurredAt: entry.occurredAt,
                        actorId: entry.actorId ? entry.actorId.toString() : undefined,
                        actorRole: entry.actorRole,
                        publicNote: entry.publicNote ?? undefined,
                    })),
                    activePostponementRequest: mapPostponementRequest(
                        document.executionDetails.activePostponementRequest
                    ),
                    postponementHistory: document.executionDetails.postponementHistory
                        ?.map((entry) => mapPostponementRequest(entry))
                        .filter((entry): entry is IssuePostponementRequest => Boolean(entry)),
                    actualStartedAt: document.executionDetails.actualStartedAt ?? undefined,
                    actualStartedBy: document.executionDetails.actualStartedBy
                        ? document.executionDetails.actualStartedBy.toString()
                        : undefined,
                    delayedDetectedAt: document.executionDetails.delayedDetectedAt ?? undefined,
                    completionProofs: document.executionDetails.completionProofs?.map((img) => ({
                        url: img.url,
                        key: img.key,
                        mimeType: img.mimeType,
                        size: img.size,
                        originalName: img.originalName,
                    })),
                    completionDescription: document.executionDetails.completionDescription ?? undefined,
                    completionSubmittedAt: document.executionDetails.completionSubmittedAt ?? undefined,
                    completionStatus: document.executionDetails.completionStatus ?? undefined,
                    completionReviewedBy: document.executionDetails.completionReviewedBy?.toString() ?? undefined,
                    completionReviewedAt: document.executionDetails.completionReviewedAt ?? undefined,
                    completionRejectionReason: document.executionDetails.completionRejectionReason ?? undefined,
                    completionReviewHistory: document.executionDetails.completionReviewHistory?.map(
                        mapCompletionReviewEntry
                    ),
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
