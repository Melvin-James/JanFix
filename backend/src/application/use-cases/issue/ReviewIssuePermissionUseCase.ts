import { Types } from "mongoose";
import { HttpStatusCode } from "../../../shared/enums/HttpStatusCode.ts";
import ApiError from "../../../shared/utils/apiError.ts";
import { ExecutionStatus } from "../../../domain/enums/ExecutionStatus.ts";
import { IssueStatus } from "../../../domain/enums/IssueStatus.ts";
import { ProposalFundingType } from "../../../domain/enums/ProposalFundingType.ts";
import { NotificationType } from "../../../domain/enums/NotificationType.ts";
import type { IIssueRepository } from "../../../domain/interface/IIssueRepository.ts";
import type { IProposalRepository } from "../../../domain/interface/IProposalRepository.ts";
import type { INotificationRepository } from "../../../domain/interface/INotificationRepository.ts";
import type { INotificationRealtimePublisher } from "../../../domain/interface/INotificationRealtimePublisher.ts";
import { IssueModel } from "../../../infrastructure/models/IssueModel.ts";
import { IssueMapper } from "../../../infrastructure/mappers/IssueMapper.ts";
import { SocketNotificationPublisher } from "../../../infrastructure/socket/SocketNotificationPublisher.ts";

export interface ReviewIssuePermissionInput {
    issueId: string;
    adminUserId: string;
    decision: "APPROVE" | "REJECT";
    rejectionReason?: string;
}

export class ReviewIssuePermissionUseCase {
    constructor(
        private readonly _issueRepository: IIssueRepository,
        private readonly _proposalRepository: IProposalRepository,
        private readonly _notificationRepository?: INotificationRepository,
        private readonly _realtimePublisher: INotificationRealtimePublisher = new SocketNotificationPublisher()
    ) {}

    async execute(input: ReviewIssuePermissionInput) {
        const { issueId, adminUserId, decision, rejectionReason } = input;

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
                `Issue is not in PERMISSION_PENDING status (current: ${issue.status}).`
            );
        }

        if (!issue.permissionReview || !issue.permissionReview.document?.url) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                "Cannot review permission: no permission document has been submitted yet."
            );
        }

        if (decision === "REJECT" && (!rejectionReason || !rejectionReason.trim())) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                "A rejection reason is required when rejecting permission."
            );
        }

        const now = new Date();
        const isNgoOwn =
            issue.fundingSnapshot?.fundingType === ProposalFundingType.NGO_OWN_FUNDING;
        const nextStatus =
            decision === "APPROVE"
                ? isNgoOwn
                    ? IssueStatus.PLANNED
                    : IssueStatus.FUNDRAISING
                : IssueStatus.PERMISSION_PENDING;

        const updatePayload: Record<string, unknown> = {
            status: nextStatus,
            "permissionReview.status": decision === "APPROVE" ? "APPROVED" : "REJECTED",
            "permissionReview.reviewedBy": new Types.ObjectId(adminUserId),
            "permissionReview.reviewedAt": now,
        };

        if (decision === "APPROVE") {
            updatePayload.permissionApprovedAt = now;
            updatePayload["permissionReview.rejectionReason"] = undefined;
            if (isNgoOwn) {
                updatePayload["executionDetails.plannedAt"] = now;
                updatePayload["executionDetails.executionStatus"] = ExecutionStatus.UPCOMING;
            }
        } else {
            updatePayload["permissionReview.rejectionReason"] = rejectionReason!.trim();
        }

        const updatedDoc = await IssueModel.findOneAndUpdate(
            {
                _id: new Types.ObjectId(issueId),
                status: IssueStatus.PERMISSION_PENDING,
                "permissionReview.status": "PENDING",
            },
            { $set: updatePayload },
            { returnDocument: "after" }
        ).populate("category");

        if (!updatedDoc) {
            throw new ApiError(
                HttpStatusCode.CONFLICT,
                "Permission review could not be completed because the issue state changed concurrently."
            );
        }

        const updated = IssueMapper.toEntity(updatedDoc);

        if (this._notificationRepository && issue.selectedProposalId) {
            try {
                const selectedProposal = await this._proposalRepository.findById(
                    issue.selectedProposalId
                );
                const notifications = [];

                if (selectedProposal) {
                    notifications.push({
                        recipientId: selectedProposal.providerId,
                        type:
                            decision === "APPROVE"
                                ? NotificationType.PERMISSION_APPROVED
                                : NotificationType.PERMISSION_REJECTED,
                        title:
                            decision === "APPROVE"
                                ? "Authority Permission Approved"
                                : "Authority Permission Rejected",
                        message:
                            decision === "APPROVE"
                                ? isNgoOwn
                                    ? `Your permission document for "${issue.title}" was approved. The project is now PLANNED.`
                                    : `Your permission document for "${issue.title}" was approved. Community fundraising is now live!`
                                : `Your permission document for "${issue.title}" was rejected: ${rejectionReason!.trim()}. Please upload a corrected document.`,
                        issueId: issue.id,
                        proposalId: selectedProposal.id,
                        isRead: false,
                    });
                }

                if (decision === "APPROVE" && issue.createdBy) {
                    notifications.push({
                        recipientId: issue.createdBy,
                        type: NotificationType.PERMISSION_APPROVED,
                        title: "Authority Permission Approved",
                        message: isNgoOwn
                            ? `Authority permission for "${issue.title}" has been approved. The project is now planned for execution.`
                            : `Authority permission for "${issue.title}" has been approved. Community fundraising is now officially open!`,
                        issueId: issue.id,
                        isRead: false,
                    });
                }

                if (notifications.length > 0) {
                    const created = await this._notificationRepository.createMany(notifications);
                    this._realtimePublisher.publishMany(created);
                }
            } catch {
                // Fail-safe notification
            }
        }

        return updated;
    }
}
