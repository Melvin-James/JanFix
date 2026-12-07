import type { Document } from "mongoose";
import type { CommunityChatRoom } from "../../domain/entities/CommunityChatRoom.ts";
import type { CommunityChatRoomDocument } from "../models/CommunityChatRoomModel.ts";

export class CommunityChatRoomMapper {
    static toEntity(doc: Document): CommunityChatRoom {
        const document = doc as CommunityChatRoomDocument;
        return {
            id: document._id.toString(),
            issueId: document.issueId.toString(),
            status: document.status,
            lastMessageAt: document.lastMessageAt,
            archivedAt: document.archivedAt,
            createdAt: document.createdAt,
            updatedAt: document.updatedAt,
        };
    }
}
