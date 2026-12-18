import type { IUserRepository } from "../../../domain/interface/IUserRepository.ts";
import type { IIssueRepository } from "../../../domain/interface/IIssueRepository.ts";
import type { IProposalRepository } from "../../../domain/interface/IProposalRepository.ts";
import type { ICommunityActivityRegistrationRepository } from "../../../domain/interface/ICommunityActivityRegistrationRepository.ts";
import type { ICommunityChatRoomRepository } from "../../../domain/interface/ICommunityChatRoomRepository.ts";
import type { Issue } from "../../../domain/entities/Issue.ts";
import type { User } from "../../../domain/entities/User.ts";
import type { CommunityChatRoom } from "../../../domain/entities/CommunityChatRoom.ts";
import { AccountStatus } from "../../../domain/enums/AccountStatus.ts";
import { IssueStatus } from "../../../domain/enums/IssueStatus.ts";
import { Role } from "../../../domain/enums/Role.ts";
import { AppMessages } from "../../../shared/constants/messages.ts";
import ApiError from "../../../shared/utils/apiError.ts";
import { HttpStatusCode } from "../../../shared/enums/HttpStatusCode.ts";

export type ChatAccessOperation = "READ_HISTORY" | "JOIN_ROOM" | "SEND_MESSAGE";

export interface AuthorizedChatContext {
    user: User;
    issue: Issue;
    room?: CommunityChatRoom | null;
}

const PERMITTED_CHAT_STATUSES: IssueStatus[] = [
    IssueStatus.FUNDRAISING,
    IssueStatus.PLANNED,
    IssueStatus.ONGOING,
];

export class AuthorizeCommunityChatAccessUseCase {
    constructor(
        private readonly _userRepository: IUserRepository,
        private readonly _issueRepository: IIssueRepository,
        private readonly _proposalRepository: IProposalRepository,
        private readonly _registrationRepository: ICommunityActivityRegistrationRepository,
        private readonly _chatRoomRepository: ICommunityChatRoomRepository
    ) {}

    async execute(
        issueId: string,
        userId: string,
        _operation: ChatAccessOperation
    ): Promise<AuthorizedChatContext> {
        if (!userId) {
            throw new ApiError(HttpStatusCode.UNAUTHORIZED, "Authentication required to access community chat");
        }

        if (!issueId) {
            throw new ApiError(HttpStatusCode.BAD_REQUEST, "Activity identifier is required");
        }

        const user = await this._userRepository.findById(userId);
        if (!user) {
            throw new ApiError(HttpStatusCode.UNAUTHORIZED, "Authenticated user not found");
        }

        if (user.accountStatus === AccountStatus.BLOCKED) {
            throw new ApiError(HttpStatusCode.FORBIDDEN, "Your account has been blocked");
        }

        if (user.roles?.includes(Role.ADMIN)) {
            throw new ApiError(HttpStatusCode.FORBIDDEN, AppMessages.ERROR.FORBIDDEN);
        }

        const issue = await this._issueRepository.findById(issueId);
        if (!issue) {
            throw new ApiError(HttpStatusCode.NOT_FOUND, "Community activity not found");
        }

        if (!issue.isCommunityIssue) {
            throw new ApiError(HttpStatusCode.BAD_REQUEST, "This issue is not a community activity");
        }

        if (!issue.selectedProposalId) {
            throw new ApiError(HttpStatusCode.BAD_REQUEST, "No selected proposal found for this activity");
        }

        const proposal = await this._proposalRepository.findById(issue.selectedProposalId);
        if (!proposal || !proposal.ngoDetails?.requiresCommunityChat) {
            throw new ApiError(HttpStatusCode.FORBIDDEN, "Community chat is not enabled for this activity");
        }

        if (!PERMITTED_CHAT_STATUSES.includes(issue.status)) {
            if (issue.status === IssueStatus.COMPLETED) {
                throw new ApiError(HttpStatusCode.FORBIDDEN, "This community activity has been completed and its chat is closed");
            }
            throw new ApiError(HttpStatusCode.FORBIDDEN, "Community chat is not available for this activity status");
        }

        const isRegistered = await this._registrationRepository.isUserRegistered(issueId, userId);
        if (!isRegistered) {
            throw new ApiError(
                HttpStatusCode.FORBIDDEN,
                "Only registered participants can access this community activity chat"
            );
        }

        const room = await this._chatRoomRepository.findByIssueId(issueId);
        if (room && room.status === "ARCHIVED") {
            throw new ApiError(HttpStatusCode.FORBIDDEN, "This community activity chat has been closed");
        }

        return {
            user,
            issue,
            room,
        };
    }
}
