import type { CommunityChatMessage } from "../entities/CommunityChatMessage.ts";

export interface ChatMessageCursor {
    beforeCreatedAt: Date;
    beforeId: string;
}

export interface PaginatedChatMessages {
    messages: CommunityChatMessage[];
    hasMore: boolean;
    nextCursor: {
        beforeCreatedAt: string;
        beforeId: string;
    } | null;
}

export interface ICommunityChatMessageRepository {
    saveMessage(message: Omit<CommunityChatMessage, "id" | "createdAt">): Promise<CommunityChatMessage>;
    findByClientMessageId(
        roomId: string,
        senderId: string,
        clientMessageId: string
    ): Promise<CommunityChatMessage | null>;
    findByRoomIdPaginated(
        roomId: string,
        limit: number,
        cursor?: ChatMessageCursor
    ): Promise<PaginatedChatMessages>;
}
