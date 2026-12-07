import type { ICommunityChatRoomRepository } from "../../../domain/interface/ICommunityChatRoomRepository.ts";
import type { ICommunityActivityRegistrationRepository } from "../../../domain/interface/ICommunityActivityRegistrationRepository.ts";
import type { CommunityChatRoomResponseDTO } from "../../dto/chat/CommunityChatDTO.ts";
import type { AuthorizeCommunityChatAccessUseCase } from "./AuthorizeCommunityChatAccessUseCase.ts";

export class GetCommunityChatRoomUseCase {
    constructor(
        private readonly _authorizeChat: AuthorizeCommunityChatAccessUseCase,
        private readonly _chatRoomRepository: ICommunityChatRoomRepository,
        private readonly _registrationRepository: ICommunityActivityRegistrationRepository
    ) {}

    async execute(issueId: string, userId: string): Promise<CommunityChatRoomResponseDTO> {
        const { issue } = await this._authorizeChat.execute(issueId, userId, "JOIN_ROOM");

        const room = await this._chatRoomRepository.findOrCreateByIssueId(issueId);
        const participantCount =
            issue.communityParticipantCount ??
            (await this._registrationRepository.getRegistrationCount(issueId));

        return {
            roomId: room.id || "",
            issueId: issue.id || issueId,
            issueTitle: issue.title,
            roomStatus: room.status,
            participantCount,
            requiresCommunityChat: true,
            currentUserId: userId,
        };
    }
}
