import mongoose, { Types } from "mongoose";
import { HttpStatusCode } from "../../../shared/enums/HttpStatusCode.ts";
import ApiError from "../../../shared/utils/apiError.ts";
import { IssueStatus } from "../../../domain/enums/IssueStatus.ts";
import { ProposalFundingType } from "../../../domain/enums/ProposalFundingType.ts";
import { ProposalStatus } from "../../../domain/enums/ProposalStatus.ts";
import { NotificationType } from "../../../domain/enums/NotificationType.ts";
import type { IIssueRepository } from "../../../domain/interface/IIssueRepository.ts";
import type { IProposalRepository } from "../../../domain/interface/IProposalRepository.ts";
import type { IProviderWalletRepository } from "../../../domain/interface/IProviderWalletRepository.ts";
import type { INotificationRepository } from "../../../domain/interface/INotificationRepository.ts";
import type { IUserRepository } from "../../../domain/interface/IUserRepository.ts";
import { UserRepository } from "../../../infrastructure/repositories/UserRepository.ts";
import { IssueModel } from "../../../infrastructure/models/IssueModel.ts";
import { IssueMapper } from "../../../infrastructure/mappers/IssueMapper.ts";
import { IssueAppMapper } from "../../mappers/IssueAppMapper.ts";
import { NotificationOutboxService } from "../../services/NotificationOutboxService.ts";

export class ReleaseOperationalSupportUseCase {
    constructor(
        private readonly _issueRepository: IIssueRepository,
        private readonly _proposalRepository: IProposalRepository,
        private readonly _walletRepository: IProviderWalletRepository,
        private readonly _notificationRepository?: INotificationRepository,
        private readonly _userRepository: IUserRepository = new UserRepository()
    ) {}

    async execute(issueId: string, adminUserId: string) {
        if (!Types.ObjectId.isValid(issueId)) {
            throw new ApiError(HttpStatusCode.BAD_REQUEST, "Invalid issue ID.");
        }
        if (!Types.ObjectId.isValid(adminUserId)) {
            throw new ApiError(HttpStatusCode.UNAUTHORIZED, "Invalid admin user ID.");
        }

        const issue = await this._issueRepository.findById(issueId);
        if (!issue || !issue.id) {
            throw new ApiError(HttpStatusCode.NOT_FOUND, "Issue not found.");
        }

        if (issue.status !== IssueStatus.GOAL_REACHED) {
            if (issue.fundingSnapshot?.operationalSupportReleasedAt) {
                throw new ApiError(
                    HttpStatusCode.CONFLICT,
                    "Operational support has already been released for this issue."
                );
            }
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

        if (!issue.executionDetails?.expectedStartDate) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                "Expected work-start date must be submitted by the provider before operational support release."
            );
        }

        if (issue.fundingSnapshot.operationalSupportReleasedAt) {
            throw new ApiError(
                HttpStatusCode.CONFLICT,
                "Operational support has already been released for this issue."
            );
        }

        const operationalSupportPaise = issue.fundingSnapshot.operationalSupportPaise ?? 0;
        if (!Number.isInteger(operationalSupportPaise) || operationalSupportPaise <= 0) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                "Invalid operational support amount in funding snapshot."
            );
        }

        const selectedProposal = await this._proposalRepository.findById(issue.selectedProposalId);
        if (
            !selectedProposal ||
            !selectedProposal.id ||
            selectedProposal.status !== ProposalStatus.SELECTED ||
            selectedProposal.issueId !== issue.id
        ) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                "Selected proposal is invalid or does not belong to this issue."
            );
        }

        if (!Types.ObjectId.isValid(selectedProposal.providerId)) {
            throw new ApiError(HttpStatusCode.BAD_REQUEST, "Selected provider reference is invalid.");
        }

        const providerUser = await this._userRepository.findById(selectedProposal.providerId);
        if (!providerUser || !providerUser.id) {
            throw new ApiError(HttpStatusCode.NOT_FOUND, "Selected service provider is unavailable.");
        }

        const alreadyCredited = await this._walletRepository.hasTransactionForIssue(
            issue.id,
            "OPERATIONAL_SUPPORT"
        );
        if (alreadyCredited) {
            throw new ApiError(
                HttpStatusCode.CONFLICT,
                "Operational support has already been released for this issue."
            );
        }

        const now = new Date();
        const session = await mongoose.startSession();
        let walletResult;
        let updatedIssueDoc;

        try {
            session.startTransaction();

            const claimed = await IssueModel.findOneAndUpdate(
                {
                    _id: new Types.ObjectId(issueId),
                    status: IssueStatus.GOAL_REACHED,
                    selectedProposalId: new Types.ObjectId(issue.selectedProposalId),
                    "fundingSnapshot.fundingType": ProposalFundingType.COMMUNITY_FUNDING,
                    "fundingSnapshot.operationalSupportReleasedAt": { $exists: false },
                    "executionDetails.expectedStartDate": { $exists: true, $ne: null },
                },
                {
                    $set: {
                        status: IssueStatus.PLANNED,
                        "executionDetails.plannedAt": now,
                        "fundingSnapshot.operationalSupportReleasedAt": now,
                        "fundingSnapshot.operationalSupportReleasedBy": new Types.ObjectId(adminUserId),
                    },
                },
                { returnDocument: "after", session }
            ).populate("category", "name");

            if (!claimed) {
                throw new ApiError(
                    HttpStatusCode.CONFLICT,
                    "Operational support has already been released or issue status changed."
                );
            }
            updatedIssueDoc = claimed;

            await this._walletRepository.getOrCreateWallet(selectedProposal.providerId, session);

            walletResult = await this._walletRepository.creditWalletAtomic(
                {
                    providerUserId: selectedProposal.providerId,
                    issueId: issue.id,
                    proposalId: selectedProposal.id,
                    type: "OPERATIONAL_SUPPORT",
                    amountPaise: operationalSupportPaise,
                    description: `Operational support released for ${issue.title}`,
                    releasedBy: adminUserId,
                },
                session
            );

            await session.commitTransaction();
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
                    "Operational support has already been released or is being processed concurrently."
                );
            }
            throw err;
        } finally {
            session.endSession();
        }

        if (this._notificationRepository) {
            const outboxService = new NotificationOutboxService(this._notificationRepository);
            const formattedRupees = (operationalSupportPaise / 100).toLocaleString("en-IN");
            await outboxService.dispatchWithOutboxFallback({
                dedupeKey: `OPERATIONAL_SUPPORT_RELEASED:${issue.id}:${selectedProposal.providerId}`,
                recipientId: selectedProposal.providerId,
                type: NotificationType.OPERATIONAL_SUPPORT_RELEASED,
                title: "Operational Support Released",
                message: `₹${formattedRupees} operational support has been credited to your JanFix wallet for "${issue.title}". You can view the transaction in your wallet.`,
                issueId: issue.id,
                proposalId: selectedProposal.id,
                metadata: {
                    amountPaise: operationalSupportPaise,
                    transactionId: walletResult.transaction.id,
                },
            });
        }

        const updatedEntity = IssueMapper.toEntity(updatedIssueDoc);
        return {
            issue: IssueAppMapper.toResponse(updatedEntity),
            wallet: walletResult.wallet,
            transaction: walletResult.transaction,
        };
    }
}
