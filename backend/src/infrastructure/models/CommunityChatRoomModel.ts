import { Schema, model, type Document, Types } from "mongoose";
import type { CommunityChatRoomStatus } from "../../domain/entities/CommunityChatRoom.ts";

export interface CommunityChatRoomDocument extends Document {
    issueId: Types.ObjectId;
    status: CommunityChatRoomStatus;
    lastMessageAt?: Date;
    archivedAt?: Date;
    createdAt: Date;
    updatedAt: Date;
}

const communityChatRoomSchema = new Schema<CommunityChatRoomDocument>(
    {
        issueId: {
            type: Schema.Types.ObjectId,
            ref: "Issue",
            required: [true, "Issue reference is required"],
            unique: true,
        },
        status: {
            type: String,
            enum: ["ACTIVE", "ARCHIVED"],
            default: "ACTIVE",
            required: true,
            index: true,
        },
        lastMessageAt: {
            type: Date,
        },
        archivedAt: {
            type: Date,
        },
    },
    {
        timestamps: true,
    }
);

export const CommunityChatRoomModel = model<CommunityChatRoomDocument>(
    "CommunityChatRoom",
    communityChatRoomSchema
);

export default CommunityChatRoomModel;
