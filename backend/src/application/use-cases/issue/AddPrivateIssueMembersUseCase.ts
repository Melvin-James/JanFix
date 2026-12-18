import { Types } from "mongoose";
import type { IIssueRepository } from "../../../domain/interface/IIssueRepository.ts";
import type { IUserRepository } from "../../../domain/interface/IUserRepository.ts";
import type { IPrivateIssueMemberRepository } from "../../../domain/interface/IPrivateIssueMemberRepository.ts";
import type { INotificationRepository } from "../../../domain/interface/INotificationRepository.ts";
import type { INotificationRealtimePublisher } from "../../../domain/interface/INotificationRealtimePublisher.ts";
import { SocketNotificationPublisher } from "../../../infrastructure/socket/SocketNotificationPublisher.ts";
import { IssueVisibility } from "../../../domain/enums/IssueVisibility.ts";
import { IssueStatus } from "../../../domain/enums/IssueStatus.ts";
import { AccountStatus } from "../../../domain/enums/AccountStatus.ts";
import { NotificationType } from "../../../domain/enums/NotificationType.ts";
import ApiError from "../../../shared/utils/apiError.ts";
import { HttpStatusCode } from "../../../shared/enums/HttpStatusCode.ts";

export interface AddPrivateIssueMembersResultDTO {
    addedUserIds: string[];
    alreadyMemberUserIds: string[];
}

export class AddPrivateIssueMembersUseCase {
    constructor(
        private readonly _issueRepository: IIssueRepository,
        private readonly _userRepository: IUserRepository,
        private readonly _memberRepository: IPrivateIssueMemberRepository,
        private readonly _notificationRepository: INotificationRepository,
        private readonly _realtimePublisher: INotificationRealtimePublisher = new SocketNotificationPublisher()
    ) {}

    async execute(
        issueId: string,
        requestingUserId: string,
        userIds: string[]
    ): Promise<AddPrivateIssueMembersResultDTO> {
        if (!requestingUserId) {
            throw new ApiError(HttpStatusCode.UNAUTHORIZED, "Authentication required");
        }

        const issue = await this._issueRepository.findById(issueId);
        if (!issue || !issue.id) {
            throw new ApiError(HttpStatusCode.NOT_FOUND, "Issue not found");
        }

        if (issue.visibility !== IssueVisibility.PRIVATE) {
            throw new ApiError(HttpStatusCode.BAD_REQUEST, "Members can only be added to private issues");
        }

        if (issue.status !== IssueStatus.VERIFIED) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                "Members can only be added when the private issue is in VERIFIED status"
            );
        }

        if (issue.createdBy !== requestingUserId) {
            throw new ApiError(
                HttpStatusCode.FORBIDDEN,
                "Only the original reporter can add members to this private issue"
            );
        }

        const uniqueRequestedIds = Array.from(new Set(userIds.map((id) => id.trim())));
        if (uniqueRequestedIds.includes(requestingUserId)) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                "The issue reporter is already the owner and cannot be added as a member"
            );
        }

        for (const id of uniqueRequestedIds) {
            if (!Types.ObjectId.isValid(id)) {
                throw new ApiError(HttpStatusCode.BAD_REQUEST, `Invalid user ID: ${id}`);
            }
        }

        const targetUsers = await this._userRepository.findByIds(uniqueRequestedIds);
        if (targetUsers.length !== uniqueRequestedIds.length) {
            throw new ApiError(HttpStatusCode.NOT_FOUND, "One or more selected users were not found");
        }

        for (const target of targetUsers) {
            if (target.accountStatus !== AccountStatus.ACTIVE || !target.isVerified) {
                throw new ApiError(
                    HttpStatusCode.BAD_REQUEST,
                    `User "${target.fullName}" is not eligible to be added`
                );
            }
        }

        const result = await this._memberRepository.addMembers(
            issueId,
            uniqueRequestedIds,
            requestingUserId
        );

        if (result.addedUserIds.length > 0) {
            const reporter = await this._userRepository.findById(requestingUserId);
            const reporterName = reporter?.fullName || "A JanFix user";

            const notifications = result.addedUserIds.map((recipientId) => ({
                recipientId,
                type: NotificationType.PRIVATE_ISSUE_MEMBER_ADDED,
                title: "You were added to a private issue",
                message: `${reporterName} added you to a private issue: ${issue.title}. You can now view and support this issue.`,
                issueId: issue.id,
                isRead: false,
            }));

            const created = await this._notificationRepository.createMany(notifications);
            this._realtimePublisher.publishMany(created);
        }

        return result;
    }
}
