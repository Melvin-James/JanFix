import type { ICommunityChatRoomRepository } from "../../../domain/interface/ICommunityChatRoomRepository.ts";
import type { ICommunityActivityRegistrationRepository } from "../../../domain/interface/ICommunityActivityRegistrationRepository.ts";
import { IssueStatus } from "../../../domain/enums/IssueStatus.ts";
import type { CommunityChatRoomResponseDTO } from "../../dto/chat/CommunityChatDTO.ts";
import type {
    AuthorizeCommunityChatAccessUseCase,
    ChatAccessOperation,
} from "./AuthorizeCommunityChatAccessUseCase.ts";

export class GetCommunityChatRoomUseCase {
    constructor(
        private readonly _authorizeChat: AuthorizeCommunityChatAccessUseCase,
        private readonly _chatRoomRepository: ICommunityChatRoomRepository,
        private readonly _registrationRepository: ICommunityActivityRegistrationRepository
    ) {}

    async execute(
        issueId: string,
        userId: string,
        operation: ChatAccessOperation = "READ_HISTORY"
    ): Promise<CommunityChatRoomResponseDTO> {
        const { issue, room: existingRoom } = await this._authorizeChat.execute(
            issueId,
            userId,
            operation
        );

        const isEnded =
            issue.status === IssueStatus.RESOLVED || issue.status === IssueStatus.COMPLETED;
        const room = isEnded
            ? existingRoom
            : existingRoom ?? (await this._chatRoomRepository.findOrCreateByIssueId(issueId));

        const participantCount =
            issue.communityParticipantCount ??
            (await this._registrationRepository.getRegistrationCount(issueId));

        return {
            roomId: room?.id || "",
            issueId: issue.id || issueId,
            issueTitle: issue.title,
            roomStatus: isEnded ? "ARCHIVED" : room?.status ?? "ACTIVE",
            participantCount,
            requiresCommunityChat: true,
            currentUserId: userId,
        };
    }
}
