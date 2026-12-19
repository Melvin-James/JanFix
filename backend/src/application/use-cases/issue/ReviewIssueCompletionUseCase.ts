import mongoose, { Types } from "mongoose";
import { HttpStatusCode } from "../../../shared/enums/HttpStatusCode.ts";
import ApiError from "../../../shared/utils/apiError.ts";
import { IssueStatus } from "../../../domain/enums/IssueStatus.ts";
import { ProposalFundingType } from "../../../domain/enums/ProposalFundingType.ts";
import { NotificationType } from "../../../domain/enums/NotificationType.ts";
import type { IIssueRepository } from "../../../domain/interface/IIssueRepository.ts";
import type { IProposalRepository } from "../../../domain/interface/IProposalRepository.ts";
import type { IProviderWalletRepository } from "../../../domain/interface/IProviderWalletRepository.ts";
import type { INotificationRepository } from "../../../domain/interface/INotificationRepository.ts";
import type { IUserRepository } from "../../../domain/interface/IUserRepository.ts";
import { UserRepository } from "../../../infrastructure/repositories/UserRepository.ts";
import { IssueModel } from "../../../infrastructure/models/IssueModel.ts";
import { CommunityChatRoomModel } from "../../../infrastructure/models/CommunityChatRoomModel.ts";
import { IssueMapper } from "../../../infrastructure/mappers/IssueMapper.ts";
import {
    NotificationOutboxService,
    type OutboxNotificationPayload,
} from "../../services/NotificationOutboxService.ts";
import { ResolveIssueNotificationRecipientsService } from "../../services/ResolveIssueNotificationRecipientsService.ts";

export interface ReviewIssueCompletionInput {
    issueId: string;
    adminUserId: string;
    decision: "APPROVE" | "REJECT";
    rejectionReason?: string;
}

export class ReviewIssueCompletionUseCase {
    constructor(
        private readonly _issueRepository: IIssueRepository,
        private readonly _proposalRepository: IProposalRepository,
        private readonly _walletRepository: IProviderWalletRepository,
        private readonly _notificationRepository?: INotificationRepository,
        private readonly _userRepository: IUserRepository = new UserRepository()
    ) {}

    async execute(input: ReviewIssueCompletionInput) {
        const { issueId, adminUserId, decision, rejectionReason } = input;

        if (!Types.ObjectId.isValid(issueId)) {
            throw new ApiError(HttpStatusCode.BAD_REQUEST, "Invalid issue ID.");
        }

        const issue = await this._issueRepository.findById(issueId);
        if (!issue || !issue.id) {
            throw new ApiError(HttpStatusCode.NOT_FOUND, "Issue not found.");
        }

        if (issue.status !== IssueStatus.PLANNED) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                `Completion can only be reviewed when issue is in PLANNED status (current: ${issue.status}).`
            );
        }

        if (
            !issue.executionDetails ||
            !issue.executionDetails.completionProofs?.length ||
            issue.executionDetails.completionStatus !== "PENDING"
        ) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                "No pending completion proof submission found for this issue."
            );
        }

        if (decision === "REJECT" && (!rejectionReason || !rejectionReason.trim())) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                "A rejection reason is required when rejecting completion proof."
            );
        }

        const selectedProposal = issue.selectedProposalId
            ? await this._proposalRepository.findById(issue.selectedProposalId)
            : null;
        if (!selectedProposal) {
            throw new ApiError(HttpStatusCode.NOT_FOUND, "Selected proposal not found.");
        }

        const now = new Date();
        const hasPendingHistoryEntry = Boolean(
            issue.executionDetails.completionReviewHistory?.some((e) => e.status === "PENDING")
        );
        const outboxService = this._notificationRepository
            ? new NotificationOutboxService(this._notificationRepository)
            : null;

        if (decision === "REJECT") {
            const trimmedReason = rejectionReason!.trim();
            const reviewEventKey = `${now.getTime()}`;

            const outboxPayloads: OutboxNotificationPayload[] = this._notificationRepository
                ? [
                    {
                        dedupeKey: `COMPLETION_PROOF_REJECTED:${issue.id}:${reviewEventKey}:${selectedProposal.providerId}`,
                        recipientId: selectedProposal.providerId,
                        type: NotificationType.COMPLETION_PROOF_REJECTED,
                        title: "Completion Proof Rejected",
                        message: `Your completion proof for "${issue.title}" was rejected: ${trimmedReason}. Please upload updated proof photos.`,
                        issueId: issue.id,
                        proposalId: selectedProposal.id,
                        metadata: {
                            reviewedAt: now.toISOString(),
                            rejectionReason: trimmedReason,
                        },
                    },
                ]
                : [];

            const session = await mongoose.startSession();
            let rejectedDoc;
            let enqueuedDedupeKeys: string[] = [];

            try {
                session.startTransaction();

                const setPayload: Record<string, unknown> = {
                    "executionDetails.completionStatus": "REJECTED",
                    "executionDetails.completionReviewedBy": new Types.ObjectId(adminUserId),
                    "executionDetails.completionReviewedAt": now,
                    "executionDetails.completionRejectionReason": trimmedReason,
                };

                const pushPayload: Record<string, unknown> = {
                    "executionDetails.scheduleHistory": {
                        eventType: "COMPLETION_REJECTED",
                        scheduleVersion: issue.executionDetails.activeSchedule?.version,
                        occurredAt: now,
                        actorId: new Types.ObjectId(adminUserId),
                        actorRole: "ADMIN",
                        publicNote: "Completion submission rejected by admin; awaiting resubmission.",
                    },
                };

                if (hasPendingHistoryEntry) {
                    setPayload["executionDetails.completionReviewHistory.$[pending].status"] =
                        "REJECTED";
                    setPayload["executionDetails.completionReviewHistory.$[pending].reviewedBy"] =
                        new Types.ObjectId(adminUserId);
                    setPayload["executionDetails.completionReviewHistory.$[pending].reviewedAt"] =
                        now;
                    setPayload[
                        "executionDetails.completionReviewHistory.$[pending].rejectionReason"
                    ] = trimmedReason;
                } else {
                    pushPayload["executionDetails.completionReviewHistory"] = {
                        status: "REJECTED",
                        description: issue.executionDetails.completionDescription,
                        proofCount: issue.executionDetails.completionProofs.length,
                        submittedAt: issue.executionDetails.completionSubmittedAt ?? now,
                        submittedBy: new Types.ObjectId(selectedProposal.providerId),
                        reviewedBy: new Types.ObjectId(adminUserId),
                        reviewedAt: now,
                        rejectionReason: trimmedReason,
                    };
                }

                rejectedDoc = await IssueModel.findOneAndUpdate(
                    {
                        _id: new Types.ObjectId(issueId),
                        status: IssueStatus.PLANNED,
                        "executionDetails.completionStatus": "PENDING",
                    },
                    {
                        $set: setPayload,
                        $push: pushPayload,
                    },
                    {
                        returnDocument: "after",
                        session,
                        ...(hasPendingHistoryEntry
                            ? { arrayFilters: [{ "pending.status": "PENDING" }] }
                            : {}),
                    }
                ).populate("category");

                if (!rejectedDoc) {
                    throw new ApiError(
                        HttpStatusCode.CONFLICT,
                        "Completion review state changed concurrently."
                    );
                }

                if (outboxService && outboxPayloads.length > 0) {
                    enqueuedDedupeKeys = await outboxService.enqueueInTransaction(
                        outboxPayloads,
                        session
                    );
                }

                await session.commitTransaction();
            } catch (err) {
                await session.abortTransaction();
                throw err;
            } finally {
                session.endSession();
            }

            if (outboxService && enqueuedDedupeKeys.length > 0) {
                await outboxService.deliverByDedupeKeys(enqueuedDedupeKeys);
            }

            return IssueMapper.toEntity(rejectedDoc);
        }

        // APPROVE path
        const isCommunityFunded =
            issue.fundingSnapshot?.fundingType === ProposalFundingType.COMMUNITY_FUNDING;

        if (isCommunityFunded) {
            if (!issue.fundingSnapshot?.operationalSupportReleasedAt) {
                throw new ApiError(
                    HttpStatusCode.BAD_REQUEST,
                    "Operational support must be released before final completion approval."
                );
            }
            if (issue.fundingSnapshot?.finalReleaseCreditedAt) {
                throw new ApiError(
                    HttpStatusCode.CONFLICT,
                    "Final release has already been credited for this issue."
                );
            }
        }

        const finalReleasePaise = issue.fundingSnapshot?.finalReleasePaise ?? 0;

        const outboxPayloads: OutboxNotificationPayload[] = [];
        if (this._notificationRepository) {
            const recipientResolver = new ResolveIssueNotificationRecipientsService(
                this._userRepository
            );
            const participantIds = await recipientResolver.getRelevantIssueUserIds({
                issueId: issue.id,
                createdBy: issue.createdBy,
                visibility: issue.visibility,
                isCommunityIssue: issue.isCommunityIssue,
                excludeUserIds: [selectedProposal.providerId, adminUserId],
            });

            outboxPayloads.push({
                dedupeKey: `ISSUE_RESOLVED:${issue.id}:${selectedProposal.providerId}`,
                recipientId: selectedProposal.providerId,
                type: NotificationType.ISSUE_RESOLVED,
                title: "Civic Issue Resolved!",
                message: isCommunityFunded
                    ? `Completion for "${issue.title}" was approved! Your final release of ₹${(finalReleasePaise / 100).toLocaleString("en-IN")} has been credited to your JanFix wallet.`
                    : `Completion for "${issue.title}" was approved and the issue is now marked RESOLVED.`,
                issueId: issue.id,
                proposalId: selectedProposal.id!,
                metadata: {
                    resolvedAt: now.toISOString(),
                    ...(isCommunityFunded ? { finalReleasePaise } : {}),
                },
            });

            for (const participantId of participantIds) {
                outboxPayloads.push({
                    dedupeKey: `ISSUE_RESOLVED:${issue.id}:${participantId}`,
                    recipientId: participantId,
                    type: NotificationType.ISSUE_RESOLVED,
                    title:
                        participantId === issue.createdBy
                            ? "Your Reported Issue Is Resolved!"
                            : "Civic Issue Resolved!",
                    message: `"${issue.title}" has been verified as completed and marked RESOLVED.`,
                    issueId: issue.id,
                    proposalId: selectedProposal.id!,
                    metadata: {
                        resolvedAt: now.toISOString(),
                    },
                });
            }
        }

        const session = await mongoose.startSession();
        let updatedEntity;
        let enqueuedDedupeKeys: string[] = [];

        try {
            session.startTransaction();

            const setFields: Record<string, unknown> = {
                status: IssueStatus.RESOLVED,
                resolvedAt: now,
                "executionDetails.completionStatus": "APPROVED",
                "executionDetails.completionReviewedBy": new Types.ObjectId(adminUserId),
                "executionDetails.completionReviewedAt": now,
            };

            const pushFields: Record<string, unknown> = {
                "executionDetails.scheduleHistory": {
                    eventType: "COMPLETION_APPROVED",
                    scheduleVersion: issue.executionDetails.activeSchedule?.version,
                    occurredAt: now,
                    actorId: new Types.ObjectId(adminUserId),
                    actorRole: "ADMIN",
                    publicNote: "Completion verified by admin; issue marked RESOLVED.",
                },
            };

            if (hasPendingHistoryEntry) {
                setFields["executionDetails.completionReviewHistory.$[pending].status"] = "APPROVED";
                setFields["executionDetails.completionReviewHistory.$[pending].reviewedBy"] =
                    new Types.ObjectId(adminUserId);
                setFields["executionDetails.completionReviewHistory.$[pending].reviewedAt"] = now;
            } else {
                pushFields["executionDetails.completionReviewHistory"] = {
                    status: "APPROVED",
                    description: issue.executionDetails.completionDescription,
                    proofCount: issue.executionDetails.completionProofs.length,
                    submittedAt: issue.executionDetails.completionSubmittedAt ?? now,
                    submittedBy: new Types.ObjectId(selectedProposal.providerId),
                    reviewedBy: new Types.ObjectId(adminUserId),
                    reviewedAt: now,
                };
            }

            const filter: Record<string, unknown> = {
                _id: new Types.ObjectId(issueId),
                status: IssueStatus.PLANNED,
                "executionDetails.completionStatus": "PENDING",
            };

            if (isCommunityFunded) {
                filter["fundingSnapshot.finalReleaseCreditedAt"] = { $exists: false };
                setFields["fundingSnapshot.finalReleaseCreditedAt"] = now;
                setFields["fundingSnapshot.finalReleaseCreditedBy"] = new Types.ObjectId(adminUserId);
            }

            const approvedDoc = await IssueModel.findOneAndUpdate(
                filter,
                {
                    $set: setFields,
                    $unset: { "executionDetails.completionRejectionReason": 1 },
                    $push: pushFields,
                },
                {
                    returnDocument: "after",
                    session,
                    ...(hasPendingHistoryEntry
                        ? { arrayFilters: [{ "pending.status": "PENDING" }] }
                        : {}),
                }
            ).populate("category");

            if (!approvedDoc) {
                throw new ApiError(
                    HttpStatusCode.CONFLICT,
                    "Completion approval failed because the issue state changed concurrently."
                );
            }

            await CommunityChatRoomModel.updateOne(
                {
                    issueId: new Types.ObjectId(issueId),
                    status: { $ne: "ARCHIVED" },
                },
                {
                    $set: {
                        status: "ARCHIVED",
                        archivedAt: now,
                    },
                },
                { session }
            );

            if (isCommunityFunded && finalReleasePaise > 0) {
                await this._walletRepository.creditWalletAtomic(
                    {
                        providerUserId: selectedProposal.providerId,
                        issueId: issue.id,
                        proposalId: selectedProposal.id!,
                        type: "COMPLETION_RELEASE",
                        amountPaise: finalReleasePaise,
                        description: `Final completion release (${issue.fundingSnapshot?.finalReleasePercent ?? 80}%) credited for "${issue.title}"`,
                        releasedBy: adminUserId,
                    },
                    session
                );
            }

            if (outboxService && outboxPayloads.length > 0) {
                enqueuedDedupeKeys = await outboxService.enqueueInTransaction(
                    outboxPayloads,
                    session
                );
            }

            await session.commitTransaction();
            updatedEntity = IssueMapper.toEntity(approvedDoc);
        } catch (err: unknown) {
            await session.abortTransaction();
            const mongoErr = err as { code?: number; errorLabels?: string[] };
            if (
                mongoErr?.code === 11000 ||
                mongoErr?.code === 112 ||
                mongoErr?.errorLabels?.includes("TransientTransactionError")
            ) {
                throw new ApiError(
                    HttpStatusCode.CONFLICT,
                    "Final completion release has already been credited or is being processed concurrently."
                );
            }
            throw err;
        } finally {
            session.endSession();
        }

        if (outboxService && enqueuedDedupeKeys.length > 0) {
            await outboxService.deliverByDedupeKeys(enqueuedDedupeKeys);
        }

        return updatedEntity;
    }
}
