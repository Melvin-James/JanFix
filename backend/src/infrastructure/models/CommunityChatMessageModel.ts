import { Schema, model, type Document, Types } from "mongoose";
import type { CommunityChatMessageType } from "../../domain/entities/CommunityChatMessage.ts";

export interface CommunityChatMessageDocument extends Document {
    roomId: Types.ObjectId;
    issueId: Types.ObjectId;
    senderId: Types.ObjectId;
    senderName?: string;
    message: string;
    messageType: CommunityChatMessageType;
    clientMessageId?: string;
    createdAt: Date;
}

const communityChatMessageSchema = new Schema<CommunityChatMessageDocument>(
    {
        roomId: {
            type: Schema.Types.ObjectId,
            ref: "CommunityChatRoom",
            required: [true, "Room reference is required"],
        },
        issueId: {
            type: Schema.Types.ObjectId,
            ref: "Issue",
            required: [true, "Issue reference is required"],
        },
        senderId: {
            type: Schema.Types.ObjectId,
            ref: "User",
            required: [true, "Sender reference is required"],
        },
        senderName: {
            type: String,
            trim: true,
            maxlength: 120,
        },
        message: {
            type: String,
            required: [true, "Message content is required"],
            trim: true,
            minlength: 1,
            maxlength: 2000,
        },
        messageType: {
            type: String,
            enum: ["TEXT", "SYSTEM"],
            default: "TEXT",
            required: true,
        },
        clientMessageId: {
            type: String,
            trim: true,
            maxlength: 100,
        },
    },
    {
        timestamps: { createdAt: true, updatedAt: false },
    }
);

// Chronological cursor pagination index
communityChatMessageSchema.index({ roomId: 1, createdAt: -1, _id: -1 });

// Idempotent client message deduplication (only when clientMessageId is present)
communityChatMessageSchema.index(
    { roomId: 1, senderId: 1, clientMessageId: 1 },
    {
        unique: true,
        partialFilterExpression: { clientMessageId: { $type: "string" } },
    }
);

export const CommunityChatMessageModel = model<CommunityChatMessageDocument>(
    "CommunityChatMessage",
    communityChatMessageSchema
);

export default CommunityChatMessageModel;
