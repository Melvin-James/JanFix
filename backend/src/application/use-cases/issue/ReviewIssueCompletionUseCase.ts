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
import { IssueModel } from "../../../infrastructure/models/IssueModel.ts";
import { IssueMapper } from "../../../infrastructure/mappers/IssueMapper.ts";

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
        private readonly _notificationRepository?: INotificationRepository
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

        const now = new Date();

        if (decision === "REJECT") {
            const rejectedDoc = await IssueModel.findOneAndUpdate(
                {
                    _id: new Types.ObjectId(issueId),
                    status: IssueStatus.PLANNED,
                    "executionDetails.completionStatus": "PENDING",
                },
                {
                    $set: {
                        "executionDetails.completionStatus": "REJECTED",
                        "executionDetails.completionReviewedBy": new Types.ObjectId(adminUserId),
                        "executionDetails.completionReviewedAt": now,
                        "executionDetails.completionRejectionReason": rejectionReason!.trim(),
                    },
                },
                { returnDocument: "after" }
            ).populate("category");

            if (!rejectedDoc) {
                throw new ApiError(
                    HttpStatusCode.CONFLICT,
                    "Completion review state changed concurrently."
                );
            }

            if (this._notificationRepository && issue.selectedProposalId) {
                try {
                    const proposal = await this._proposalRepository.findById(issue.selectedProposalId);
                    if (proposal) {
                        await this._notificationRepository.create({
                            recipientId: proposal.providerId,
                            type: NotificationType.COMPLETION_PROOF_REJECTED,
                            title: "Completion Proof Rejected",
                            message: `Your completion proof for "${issue.title}" was rejected: ${rejectionReason!.trim()}. Please upload updated proof photos.`,
                            issueId: issue.id,
                            proposalId: proposal.id,
                            isRead: false,
                        });
                    }
                } catch {
                    // Fail-safe notification
                }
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

        const selectedProposal = issue.selectedProposalId
            ? await this._proposalRepository.findById(issue.selectedProposalId)
            : null;
        if (!selectedProposal) {
            throw new ApiError(HttpStatusCode.NOT_FOUND, "Selected proposal not found.");
        }

        const finalReleasePaise = issue.fundingSnapshot?.finalReleasePaise ?? 0;

        const session = await mongoose.startSession();
        let updatedEntity;

        try {
            session.startTransaction();

            const setFields: Record<string, unknown> = {
                status: IssueStatus.RESOLVED,
                resolvedAt: now,
                "executionDetails.completionStatus": "APPROVED",
                "executionDetails.completionReviewedBy": new Types.ObjectId(adminUserId),
                "executionDetails.completionReviewedAt": now,
            };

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
                },
                { returnDocument: "after", session }
            ).populate("category");

            if (!approvedDoc) {
                throw new ApiError(
                    HttpStatusCode.CONFLICT,
                    "Completion approval failed because the issue state changed concurrently."
                );
            }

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

        if (this._notificationRepository) {
            try {
                const notifications = [
                    {
                        recipientId: selectedProposal.providerId,
                        type: NotificationType.ISSUE_RESOLVED,
                        title: "Civic Issue Resolved!",
                        message: isCommunityFunded
                            ? `Completion for "${issue.title}" was approved! Your final release of ₹${(finalReleasePaise / 100).toLocaleString("en-IN")} has been credited to your JanFix wallet.`
                            : `Completion for "${issue.title}" was approved and the issue is now marked RESOLVED.`,
                        issueId: issue.id,
                        proposalId: selectedProposal.id!,
                        isRead: false,
                    },
                ];

                if (issue.createdBy) {
                    notifications.push({
                        recipientId: issue.createdBy,
                        type: NotificationType.ISSUE_RESOLVED,
                        title: "Your Reported Issue Is Resolved!",
                        message: `"${issue.title}" has been verified as completed and marked RESOLVED.`,
                        issueId: issue.id,
                        proposalId: selectedProposal.id!,
                        isRead: false,
                    });
                }

                await this._notificationRepository.createMany(notifications);
            } catch {
                // Fail-safe notification
            }
        }

        return updatedEntity;
    }
}
