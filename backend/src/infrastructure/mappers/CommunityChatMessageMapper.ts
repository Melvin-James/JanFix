import type { Document } from "mongoose";
import type { CommunityChatMessage } from "../../domain/entities/CommunityChatMessage.ts";
import type { CommunityChatMessageDocument } from "../models/CommunityChatMessageModel.ts";

export class CommunityChatMessageMapper {
    static toEntity(doc: Document): CommunityChatMessage {
        const document = doc as CommunityChatMessageDocument;
        return {
            id: document._id.toString(),
            roomId: document.roomId.toString(),
            issueId: document.issueId.toString(),
            senderId: document.senderId.toString(),
            senderName: document.senderName,
            message: document.message,
            messageType: document.messageType,
            clientMessageId: document.clientMessageId,
            createdAt: document.createdAt,
        };
    }
}
