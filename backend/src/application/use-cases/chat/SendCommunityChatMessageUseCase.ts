import type { ICommunityChatRoomRepository } from "../../../domain/interface/ICommunityChatRoomRepository.ts";
import type { ICommunityChatMessageRepository } from "../../../domain/interface/ICommunityChatMessageRepository.ts";
import type {
    CommunityChatMessageDTO,
    SendCommunityChatMessageRequestDTO,
} from "../../dto/chat/CommunityChatDTO.ts";
import type { AuthorizeCommunityChatAccessUseCase } from "./AuthorizeCommunityChatAccessUseCase.ts";
import ApiError from "../../../shared/utils/apiError.ts";
import { HttpStatusCode } from "../../../shared/enums/HttpStatusCode.ts";

export class SendCommunityChatMessageUseCase {
    constructor(
        private readonly _authorizeChat: AuthorizeCommunityChatAccessUseCase,
        private readonly _chatRoomRepository: ICommunityChatRoomRepository,
        private readonly _chatMessageRepository: ICommunityChatMessageRepository
    ) {}

    async execute(dto: SendCommunityChatMessageRequestDTO): Promise<{
        message: CommunityChatMessageDTO;
        isDuplicate: boolean;
    }> {
        const { issueId, userId, clientMessageId } = dto;
        const trimmedMessage = (dto.message || "").trim();

        if (!trimmedMessage) {
            throw new ApiError(HttpStatusCode.BAD_REQUEST, "Message cannot be empty");
        }

        if (trimmedMessage.length > 2000) {
            throw new ApiError(HttpStatusCode.BAD_REQUEST, "Message cannot exceed 2000 characters");
        }

        if (!clientMessageId || !clientMessageId.trim()) {
            throw new ApiError(HttpStatusCode.BAD_REQUEST, "clientMessageId is required");
        }

        const { user } = await this._authorizeChat.execute(issueId, userId, "SEND_MESSAGE");

        const room = await this._chatRoomRepository.findOrCreateByIssueId(issueId);
        if (!room.id || room.status === "ARCHIVED") {
            throw new ApiError(HttpStatusCode.FORBIDDEN, "This community activity chat has been closed");
        }

        const existing = await this._chatMessageRepository.findByClientMessageId(
            room.id,
            userId,
            clientMessageId.trim()
        );
        if (existing) {
            return {
                message: {
                    id: existing.id || "",
                    roomId: existing.roomId,
                    issueId: existing.issueId,
                    senderId: existing.senderId,
                    senderName: existing.senderName || user.fullName || "Participant",
                    message: existing.message,
                    messageType: existing.messageType,
                    clientMessageId: existing.clientMessageId,
                    createdAt: existing.createdAt
                        ? existing.createdAt.toISOString()
                        : new Date().toISOString(),
                },
                isDuplicate: true,
            };
        }

        try {
            const saved = await this._chatMessageRepository.saveMessage({
                roomId: room.id,
                issueId,
                senderId: userId,
                senderName: user.fullName,
                message: trimmedMessage,
                messageType: "TEXT",
                clientMessageId: clientMessageId.trim(),
            });

            const createdAt = saved.createdAt || new Date();
            await this._chatRoomRepository.updateLastMessageAt(room.id, createdAt);

            return {
                message: {
                    id: saved.id || "",
                    roomId: saved.roomId,
                    issueId: saved.issueId,
                    senderId: saved.senderId,
                    senderName: saved.senderName || user.fullName || "Participant",
                    message: saved.message,
                    messageType: saved.messageType,
                    clientMessageId: saved.clientMessageId,
                    createdAt: createdAt.toISOString(),
                },
                isDuplicate: false,
            };
        } catch (error: unknown) {
            // Handle concurrent duplicate clientMessageId race condition
            if (
                typeof error === "object" &&
                error !== null &&
                "code" in error &&
                (error as { code: number }).code === 11000
            ) {
                const dup = await this._chatMessageRepository.findByClientMessageId(
                    room.id,
                    userId,
                    clientMessageId.trim()
                );
                if (dup) {
                    return {
                        message: {
                            id: dup.id || "",
                            roomId: dup.roomId,
                            issueId: dup.issueId,
                            senderId: dup.senderId,
                            senderName: dup.senderName || user.fullName || "Participant",
                            message: dup.message,
                            messageType: dup.messageType,
                            clientMessageId: dup.clientMessageId,
                            createdAt: dup.createdAt
                                ? dup.createdAt.toISOString()
                                : new Date().toISOString(),
                        },
                        isDuplicate: true,
                    };
                }
            }
            throw error;
        }
    }
}
