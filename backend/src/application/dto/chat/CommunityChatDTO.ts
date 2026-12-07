import type { CommunityChatRoomStatus } from "../../../domain/entities/CommunityChatRoom.ts";
import type { CommunityChatMessageType } from "../../../domain/entities/CommunityChatMessage.ts";

export interface CommunityChatRoomResponseDTO {
    roomId: string;
    issueId: string;
    issueTitle: string;
    roomStatus: CommunityChatRoomStatus;
    participantCount: number;
    requiresCommunityChat: boolean;
    currentUserId: string;
}

export interface CommunityChatMessageDTO {
    id: string;
    roomId: string;
    issueId: string;
    senderId: string;
    senderName: string;
    message: string;
    messageType: CommunityChatMessageType;
    clientMessageId?: string | undefined;
    createdAt: string;
}

export interface GetCommunityChatMessagesResponseDTO {
    messages: CommunityChatMessageDTO[];
    hasMore: boolean;
    nextCursor: {
        beforeCreatedAt: string;
        beforeId: string;
    } | null;
}

export interface SendCommunityChatMessageRequestDTO {
    issueId: string;
    userId: string;
    message: string;
    clientMessageId: string;
}
