import { Types } from "mongoose";
import { HttpStatusCode } from "../../../shared/enums/HttpStatusCode.ts";
import ApiError from "../../../shared/utils/apiError.ts";
import { IssueStatus } from "../../../domain/enums/IssueStatus.ts";
import { NotificationType } from "../../../domain/enums/NotificationType.ts";
import { Role } from "../../../domain/enums/Role.ts";
import type { UploadedFile } from "../../../domain/entities/UploadedFile.ts";
import type { IIssueRepository } from "../../../domain/interface/IIssueRepository.ts";
import type { IProposalRepository } from "../../../domain/interface/IProposalRepository.ts";
import type { INotificationRepository } from "../../../domain/interface/INotificationRepository.ts";
import { UserModel } from "../../../infrastructure/models/UserModel.ts";

export class SubmitCompletionProofUseCase {
    constructor(
        private readonly _issueRepository: IIssueRepository,
        private readonly _proposalRepository: IProposalRepository,
        private readonly _notificationRepository?: INotificationRepository
    ) {}

    async execute(issueId: string, providerUserId: string, proofs: UploadedFile[]) {
        if (!Types.ObjectId.isValid(issueId)) {
            throw new ApiError(HttpStatusCode.BAD_REQUEST, "Invalid issue ID.");
        }

        if (!Array.isArray(proofs) || proofs.length === 0) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                "At least one completion proof photo is required."
            );
        }

        const issue = await this._issueRepository.findById(issueId);
        if (!issue || !issue.id) {
            throw new ApiError(HttpStatusCode.NOT_FOUND, "Issue not found.");
        }

        if (issue.status !== IssueStatus.PLANNED) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                `Completion proof can only be submitted when issue is in PLANNED status (current: ${issue.status}).`
            );
        }

        if (!issue.selectedProposalId) {
            throw new ApiError(HttpStatusCode.BAD_REQUEST, "No proposal selected for this issue.");
        }

        const selectedProposal = await this._proposalRepository.findById(issue.selectedProposalId);
        if (!selectedProposal || selectedProposal.providerId !== providerUserId) {
            throw new ApiError(
                HttpStatusCode.FORBIDDEN,
                "Only the selected service provider can submit completion proof."
            );
        }

        const now = new Date();
        const updated = await this._issueRepository.update(issue.id, {
            executionDetails: {
                ...(issue.executionDetails || {}),
                completionProofs: proofs,
                completionSubmittedAt: now,
                completionStatus: "PENDING",
                completionReviewedBy: undefined,
                completionReviewedAt: undefined,
                completionRejectionReason: undefined,
            },
        });

        if (this._notificationRepository) {
            try {
                const admins = await UserModel.find({ role: Role.ADMIN }).select("_id").lean();
                if (admins.length > 0) {
                    await this._notificationRepository.createMany(
                        admins.map((admin) => ({
                            recipientId: admin._id.toString(),
                            type: NotificationType.COMPLETION_PROOF_SUBMITTED,
                            title: "Completion Proof Submitted",
                            message: `The selected provider has submitted completion proof photos for "${issue.title}" for admin verification.`,
                            issueId: issue.id!,
                            proposalId: selectedProposal.id,
                            isRead: false,
                        }))
                    );
                }
            } catch {
                // Fail-safe notification
            }
        }

        return updated;
    }
}
