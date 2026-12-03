import { Schema, model, type Document, Types } from "mongoose";

export interface CommunityActivityRegistrationDocument extends Document {
    issueId: Types.ObjectId;
    userId: Types.ObjectId;
    registeredAt: Date;
    createdAt: Date;
    updatedAt: Date;
}

const communityActivityRegistrationSchema = new Schema<CommunityActivityRegistrationDocument>(
    {
        issueId: {
            type: Schema.Types.ObjectId,
            ref: "Issue",
            required: [true, "Issue reference is required"],
            index: true,
        },
        userId: {
            type: Schema.Types.ObjectId,
            ref: "User",
            required: [true, "User reference is required"],
            index: true,
        },
        registeredAt: {
            type: Date,
            required: true,
            default: Date.now,
        },
    },
    {
        timestamps: true,
    }
);

// Compound unique index: guarantees a user can register for an activity at most once,
// even under concurrent duplicate registration attempts.
communityActivityRegistrationSchema.index({ issueId: 1, userId: 1 }, { unique: true });
communityActivityRegistrationSchema.index({ issueId: 1, registeredAt: -1 });

export const CommunityActivityRegistrationModel = model<CommunityActivityRegistrationDocument>(
    "CommunityActivityRegistration",
    communityActivityRegistrationSchema
);

export default CommunityActivityRegistrationModel;
