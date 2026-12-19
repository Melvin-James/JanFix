import type { ICommunityChatRoomRepository } from "../../../domain/interface/ICommunityChatRoomRepository.ts";
import type { ICommunityChatMessageRepository } from "../../../domain/interface/ICommunityChatMessageRepository.ts";
import type { GetCommunityChatMessagesResponseDTO } from "../../dto/chat/CommunityChatDTO.ts";
import type { AuthorizeCommunityChatAccessUseCase } from "./AuthorizeCommunityChatAccessUseCase.ts";
import { IssueStatus } from "../../../domain/enums/IssueStatus.ts";
import ApiError from "../../../shared/utils/apiError.ts";
import { HttpStatusCode } from "../../../shared/enums/HttpStatusCode.ts";

export interface GetChatMessagesQuery {
    beforeCreatedAt?: string | undefined;
    beforeId?: string | undefined;
    limit?: number | undefined;
}

export class GetCommunityChatMessagesUseCase {
    constructor(
        private readonly _authorizeChat: AuthorizeCommunityChatAccessUseCase,
        private readonly _chatRoomRepository: ICommunityChatRoomRepository,
        private readonly _chatMessageRepository: ICommunityChatMessageRepository
    ) {}

    async execute(
        issueId: string,
        userId: string,
        query: GetChatMessagesQuery
    ): Promise<GetCommunityChatMessagesResponseDTO> {
        const { issue } = await this._authorizeChat.execute(issueId, userId, "READ_HISTORY");

        const isEnded =
            issue.status === IssueStatus.RESOLVED || issue.status === IssueStatus.COMPLETED;
        const room = isEnded
            ? await this._chatRoomRepository.findByIssueId(issueId)
            : await this._chatRoomRepository.findOrCreateByIssueId(issueId);
        if (!room?.id) {
            return { messages: [], hasMore: false, nextCursor: null };
        }

        const limit = query.limit ? Math.min(Math.max(1, query.limit), 50) : 30;

        let cursor = undefined;
        if (query.beforeCreatedAt && query.beforeId) {
            const parsedDate = new Date(query.beforeCreatedAt);
            if (Number.isNaN(parsedDate.getTime())) {
                throw new ApiError(HttpStatusCode.BAD_REQUEST, "Invalid cursor timestamp");
            }
            cursor = {
                beforeCreatedAt: parsedDate,
                beforeId: query.beforeId,
            };
        }

        const result = await this._chatMessageRepository.findByRoomIdPaginated(
            room.id,
            limit,
            cursor
        );

        return {
            messages: result.messages.map((m) => ({
                id: m.id || "",
                roomId: m.roomId,
                issueId: m.issueId,
                senderId: m.senderId,
                senderName: m.senderName || "Participant",
                message: m.message,
                messageType: m.messageType,
                clientMessageId: m.clientMessageId,
                createdAt: m.createdAt ? m.createdAt.toISOString() : new Date().toISOString(),
            })),
            hasMore: result.hasMore,
            nextCursor: result.nextCursor,
        };
    }
}
