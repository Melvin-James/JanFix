import { Types, type QueryFilter } from "mongoose";
import type { CommunityChatMessage } from "../../domain/entities/CommunityChatMessage.ts";
import type {
    ChatMessageCursor,
    ICommunityChatMessageRepository,
    PaginatedChatMessages,
} from "../../domain/interface/ICommunityChatMessageRepository.ts";
import {
    CommunityChatMessageModel,
    type CommunityChatMessageDocument,
} from "../models/CommunityChatMessageModel.ts";
import { CommunityChatMessageMapper } from "../mappers/CommunityChatMessageMapper.ts";

export class CommunityChatMessageRepository implements ICommunityChatMessageRepository {
    async saveMessage(
        message: Omit<CommunityChatMessage, "id" | "createdAt">
    ): Promise<CommunityChatMessage> {
        const doc = await CommunityChatMessageModel.create({
            roomId: new Types.ObjectId(message.roomId),
            issueId: new Types.ObjectId(message.issueId),
            senderId: new Types.ObjectId(message.senderId),
            ...(message.senderName !== undefined && { senderName: message.senderName }),
            message: message.message,
            messageType: message.messageType,
            ...(message.clientMessageId !== undefined && { clientMessageId: message.clientMessageId }),
        });

        return CommunityChatMessageMapper.toEntity(doc);
    }

    async findByClientMessageId(
        roomId: string,
        senderId: string,
        clientMessageId: string
    ): Promise<CommunityChatMessage | null> {
        if (!Types.ObjectId.isValid(roomId) || !Types.ObjectId.isValid(senderId)) {
            return null;
        }
        const doc = await CommunityChatMessageModel.findOne({
            roomId: new Types.ObjectId(roomId),
            senderId: new Types.ObjectId(senderId),
            clientMessageId,
        });
        return doc ? CommunityChatMessageMapper.toEntity(doc) : null;
    }

    async findByRoomIdPaginated(
        roomId: string,
        limit: number,
        cursor?: ChatMessageCursor
    ): Promise<PaginatedChatMessages> {
        if (!Types.ObjectId.isValid(roomId)) {
            return { messages: [], hasMore: false, nextCursor: null };
        }

        const safeLimit = Math.min(Math.max(1, limit), 50);
        const query: QueryFilter<CommunityChatMessageDocument> = {
            roomId: new Types.ObjectId(roomId),
        };

        if (cursor && Types.ObjectId.isValid(cursor.beforeId)) {
            const beforeObjectId = new Types.ObjectId(cursor.beforeId);
            query.$or = [
                { createdAt: { $lt: cursor.beforeCreatedAt } },
                {
                    createdAt: cursor.beforeCreatedAt,
                    _id: { $lt: beforeObjectId },
                },
            ];
        }

        const docs = await CommunityChatMessageModel.find(query)
            .sort({ createdAt: -1, _id: -1 })
            .limit(safeLimit + 1);

        const hasMore = docs.length > safeLimit;
        const pageDocs = hasMore ? docs.slice(0, safeLimit) : docs;

        // Return in chronological order (oldest -> newest) for chat UI display
        const chronological = pageDocs.reverse().map(CommunityChatMessageMapper.toEntity);

        const oldest = chronological[0];
        const nextCursor =
            hasMore && oldest && oldest.createdAt && oldest.id
                ? {
                      beforeCreatedAt: oldest.createdAt.toISOString(),
                      beforeId: oldest.id,
                  }
                : null;

        return {
            messages: chronological,
            hasMore,
            nextCursor,
        };
    }
}
