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

export class ReleaseOperationalSupportUseCase {
    constructor(
        private readonly _issueRepository: IIssueRepository,
        private readonly _proposalRepository: IProposalRepository,
        private readonly _walletRepository: IProviderWalletRepository,
        private readonly _notificationRepository?: INotificationRepository
    ) {}

    async execute(issueId: string, adminUserId: string) {
        if (!Types.ObjectId.isValid(issueId)) {
            throw new ApiError(HttpStatusCode.BAD_REQUEST, "Invalid issue ID.");
        }

        const issue = await this._issueRepository.findById(issueId);
        if (!issue || !issue.id) {
            throw new ApiError(HttpStatusCode.NOT_FOUND, "Issue not found.");
        }

        if (issue.status !== IssueStatus.GOAL_REACHED) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                `Operational support can only be released when issue is in GOAL_REACHED status (current: ${issue.status}).`
            );
        }

        if (
            !issue.fundingSnapshot ||
            issue.fundingSnapshot.fundingType !== ProposalFundingType.COMMUNITY_FUNDING
        ) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                "Operational support release is only applicable to community-funded projects."
            );
        }

        if (!issue.selectedProposalId) {
            throw new ApiError(HttpStatusCode.BAD_REQUEST, "No selected proposal found for this issue.");
        }

        if (issue.fundingSnapshot.operationalSupportReleasedAt) {
            throw new ApiError(
                HttpStatusCode.CONFLICT,
                "Operational support has already been released for this issue."
            );
        }

        const operationalSupportPaise = issue.fundingSnapshot.operationalSupportPaise ?? 0;
        if (operationalSupportPaise <= 0) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                "Invalid operational support amount in funding snapshot."
            );
        }

        const selectedProposal = await this._proposalRepository.findById(issue.selectedProposalId);
        if (!selectedProposal) {
            throw new ApiError(HttpStatusCode.NOT_FOUND, "Selected proposal not found.");
        }

        const now = new Date();
        const session = await mongoose.startSession();
        let walletResult;

        try {
            session.startTransaction();

            const claimed = await IssueModel.findOneAndUpdate(
                {
                    _id: new Types.ObjectId(issueId),
                    status: IssueStatus.GOAL_REACHED,
                    "fundingSnapshot.operationalSupportReleasedAt": { $exists: false },
                },
                {
                    $set: {
                        "fundingSnapshot.operationalSupportReleasedAt": now,
                        "fundingSnapshot.operationalSupportReleasedBy": new Types.ObjectId(adminUserId),
                    },
                },
                { returnDocument: "after", session }
            );

            if (!claimed) {
                throw new ApiError(
                    HttpStatusCode.CONFLICT,
                    "Operational support has already been released or issue status changed."
                );
            }

            walletResult = await this._walletRepository.creditWalletAtomic(
                {
                    providerUserId: selectedProposal.providerId,
                    issueId: issue.id,
                    proposalId: selectedProposal.id!,
                    type: "OPERATIONAL_SUPPORT",
                    amountPaise: operationalSupportPaise,
                    description: `Operational support (${issue.fundingSnapshot.operationalSupportPercent ?? 20}%) released for "${issue.title}"`,
                    releasedBy: adminUserId,
                },
                session
            );

            await session.commitTransaction();
        } catch (err) {
            await session.abortTransaction();
            throw err;
        } finally {
            session.endSession();
        }

        if (this._notificationRepository) {
            try {
                await this._notificationRepository.create({
                    recipientId: selectedProposal.providerId,
                    type: NotificationType.OPERATIONAL_SUPPORT_RELEASED,
                    title: "Operational Support Credited",
                    message: `Operational support of ₹${(operationalSupportPaise / 100).toLocaleString("en-IN")} has been credited to your JanFix internal wallet for "${issue.title}". Please submit your expected work-start date.`,
                    issueId: issue.id,
                    proposalId: selectedProposal.id!,
                    isRead: false,
                });
            } catch {
                // Fail-safe notification
            }
        }

        return walletResult;
    }
}
