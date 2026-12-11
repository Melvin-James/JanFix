import { Schema, model, type Document, Types } from "mongoose";
import { NotificationType } from "../../domain/enums/NotificationType.ts";

export type NotificationOutboxStatus = "PENDING" | "SENT" | "FAILED";

export interface NotificationOutboxDocument extends Document {
    dedupeKey: string;
    recipientId: Types.ObjectId;
    type: NotificationType;
    title: string;
    message: string;
    issueId?: Types.ObjectId | undefined;
    proposalId?: Types.ObjectId | undefined;
    metadata?: Record<string, unknown> | undefined;
    status: NotificationOutboxStatus;
    attempts: number;
    maxAttempts: number;
    nextAttemptAt: Date;
    lastError?: string | undefined;
    sentAt?: Date | undefined;
    createdAt: Date;
    updatedAt: Date;
}

const notificationOutboxSchema = new Schema<NotificationOutboxDocument>(
    {
        dedupeKey: {
            type: String,
            required: true,
            unique: true,
            trim: true,
        },
        recipientId: {
            type: Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        type: {
            type: String,
            enum: Object.values(NotificationType),
            required: true,
        },
        title: {
            type: String,
            required: true,
            trim: true,
            maxlength: 200,
        },
        message: {
            type: String,
            required: true,
            trim: true,
            maxlength: 1000,
        },
        issueId: {
            type: Schema.Types.ObjectId,
            ref: "Issue",
        },
        proposalId: {
            type: Schema.Types.ObjectId,
            ref: "Proposal",
        },
        metadata: {
            type: Schema.Types.Mixed,
        },
        status: {
            type: String,
            enum: ["PENDING", "SENT", "FAILED"],
            default: "PENDING",
            required: true,
            index: true,
        },
        attempts: {
            type: Number,
            default: 0,
            required: true,
        },
        maxAttempts: {
            type: Number,
            default: 10,
            required: true,
        },
        nextAttemptAt: {
            type: Date,
            default: Date.now,
            required: true,
            index: true,
        },
        lastError: {
            type: String,
            maxlength: 1000,
        },
        sentAt: {
            type: Date,
        },
    },
    {
        timestamps: true,
    }
);

notificationOutboxSchema.index({ status: 1, nextAttemptAt: 1 });

export const NotificationOutboxModel = model<NotificationOutboxDocument>(
    "NotificationOutbox",
    notificationOutboxSchema
);
