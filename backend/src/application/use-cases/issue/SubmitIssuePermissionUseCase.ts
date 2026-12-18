import { Types } from "mongoose";
import { HttpStatusCode } from "../../../shared/enums/HttpStatusCode.ts";
import ApiError from "../../../shared/utils/apiError.ts";
import { IssueStatus } from "../../../domain/enums/IssueStatus.ts";
import { NotificationType } from "../../../domain/enums/NotificationType.ts";
import type { UploadedFile } from "../../../domain/entities/UploadedFile.ts";
import type { IIssueRepository } from "../../../domain/interface/IIssueRepository.ts";
import type { IProposalRepository } from "../../../domain/interface/IProposalRepository.ts";
import type { INotificationRepository } from "../../../domain/interface/INotificationRepository.ts";
import type { INotificationRealtimePublisher } from "../../../domain/interface/INotificationRealtimePublisher.ts";
import type { IUserRepository } from "../../../domain/interface/IUserRepository.ts";
import { UserRepository } from "../../../infrastructure/repositories/UserRepository.ts";
import { SocketNotificationPublisher } from "../../../infrastructure/socket/SocketNotificationPublisher.ts";

export interface SubmitIssuePermissionInput {
    issueId: string;
    providerUserId: string;
    authorityName: string;
    referenceNumber?: string | undefined;
    issueDate?: Date | undefined;
    document: UploadedFile;
}

export class SubmitIssuePermissionUseCase {
    constructor(
        private readonly _issueRepository: IIssueRepository,
        private readonly _proposalRepository: IProposalRepository,
        private readonly _notificationRepository?: INotificationRepository,
        private readonly _userRepository: IUserRepository = new UserRepository(),
        private readonly _realtimePublisher: INotificationRealtimePublisher = new SocketNotificationPublisher()
    ) {}

    async execute(input: SubmitIssuePermissionInput) {
        const { issueId, providerUserId, authorityName, referenceNumber, issueDate, document } = input;

        if (!Types.ObjectId.isValid(issueId)) {
            throw new ApiError(HttpStatusCode.BAD_REQUEST, "Invalid issue ID.");
        }

        const issue = await this._issueRepository.findById(issueId);
        if (!issue || !issue.id) {
            throw new ApiError(HttpStatusCode.NOT_FOUND, "Issue not found.");
        }

        if (issue.status !== IssueStatus.PERMISSION_PENDING) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                `Permission documents can only be submitted when issue is in PERMISSION_PENDING status (current: ${issue.status}).`
            );
        }

        if (!issue.selectedProposalId) {
            throw new ApiError(HttpStatusCode.BAD_REQUEST, "No proposal has been selected for this issue.");
        }

        const selectedProposal = await this._proposalRepository.findById(issue.selectedProposalId);
        if (!selectedProposal || selectedProposal.providerId !== providerUserId) {
            throw new ApiError(
                HttpStatusCode.FORBIDDEN,
                "Only the selected service provider can submit permission documents for this issue."
            );
        }

        const now = new Date();
        const updated = await this._issueRepository.update(issue.id, {
            permissionReview: {
                authorityName: authorityName.trim(),
                referenceNumber: referenceNumber?.trim() || undefined,
                issueDate: issueDate || undefined,
                document,
                submittedAt: now,
                status: "PENDING",
                reviewedBy: undefined,
                reviewedAt: undefined,
                rejectionReason: undefined,
            },
        });

        if (this._notificationRepository) {
            try {
                const adminIds = await this._userRepository.findAdminIds();
                if (adminIds.length > 0) {
                    const created = await this._notificationRepository.createMany(
                        adminIds.map((adminId) => ({
                            recipientId: adminId,
                            type: NotificationType.PERMISSION_SUBMITTED,
                            title: "Authority Permission Submitted",
                            message: `The selected provider has submitted authority permission documents for "${issue.title}" for admin review.`,
                            issueId: issue.id!,
                            proposalId: selectedProposal.id,
                            isRead: false,
                        }))
                    );
                    this._realtimePublisher.publishMany(created);
                }
            } catch {
                // Fail-safe notification
            }
        }

        return updated;
    }
}
