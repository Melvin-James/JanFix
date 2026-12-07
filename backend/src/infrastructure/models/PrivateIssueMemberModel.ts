import { Schema, model, type Document, Types } from "mongoose";

export interface PrivateIssueMemberDocument extends Document {
    issueId: Types.ObjectId;
    userId: Types.ObjectId;
    addedBy: Types.ObjectId;
    addedAt: Date;
    createdAt: Date;
    updatedAt: Date;
}

const privateIssueMemberSchema = new Schema<PrivateIssueMemberDocument>(
    {
        issueId: {
            type: Schema.Types.ObjectId,
            ref: "Issue",
            required: [true, "Issue reference is required"],
        },
        userId: {
            type: Schema.Types.ObjectId,
            ref: "User",
            required: [true, "User reference is required"],
        },
        addedBy: {
            type: Schema.Types.ObjectId,
            ref: "User",
            required: [true, "AddedBy user reference is required"],
        },
        addedAt: {
            type: Date,
            required: true,
            default: Date.now,
        },
    },
    {
        timestamps: true,
    }
);

privateIssueMemberSchema.index({ issueId: 1, userId: 1 }, { unique: true });
privateIssueMemberSchema.index({ userId: 1, addedAt: -1 });
privateIssueMemberSchema.index({ issueId: 1, addedAt: -1 });

export const PrivateIssueMemberModel = model<PrivateIssueMemberDocument>(
    "PrivateIssueMember",
    privateIssueMemberSchema
);

export default PrivateIssueMemberModel;
