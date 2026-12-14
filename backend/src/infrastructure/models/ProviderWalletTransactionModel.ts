import { Schema, model, type Document, Types } from "mongoose";
import type {
    WalletTransactionDirection,
    WalletTransactionStatus,
    WalletTransactionType,
} from "../../domain/entities/ProviderWallet.ts";

export interface ProviderWalletTransactionDocument extends Document<Types.ObjectId> {
    providerUserId: Types.ObjectId;
    issueId: Types.ObjectId;
    proposalId: Types.ObjectId;
    type: WalletTransactionType;
    direction: WalletTransactionDirection;
    amountPaise: number;
    status: WalletTransactionStatus;
    description: string;
    releasedBy: Types.ObjectId;
    createdAt: Date;
    updatedAt: Date;
}

const providerWalletTransactionSchema = new Schema<ProviderWalletTransactionDocument>(
    {
        providerUserId: {
            type: Schema.Types.ObjectId,
            ref: "User",
            required: true,
            index: true,
        },
        issueId: {
            type: Schema.Types.ObjectId,
            ref: "Issue",
            required: true,
            index: true,
        },
        proposalId: {
            type: Schema.Types.ObjectId,
            ref: "Proposal",
            required: true,
        },
        type: {
            type: String,
            enum: ["OPERATIONAL_SUPPORT", "COMPLETION_RELEASE"],
            required: true,
        },
        direction: {
            type: String,
            enum: ["CREDIT"],
            default: "CREDIT",
            required: true,
        },
        amountPaise: {
            type: Number,
            required: true,
            min: 1,
        },
        status: {
            type: String,
            enum: ["COMPLETED"],
            default: "COMPLETED",
            required: true,
        },
        description: {
            type: String,
            required: true,
            trim: true,
            maxlength: 500,
        },
        releasedBy: {
            type: Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
    },
    { timestamps: true }
);

// Prevent duplicate operational support or completion release credits per issue
providerWalletTransactionSchema.index({ issueId: 1, type: 1 }, { unique: true });
providerWalletTransactionSchema.index({ providerUserId: 1, createdAt: -1 });
providerWalletTransactionSchema.index({ providerUserId: 1, type: 1, createdAt: -1 });

export const ProviderWalletTransactionModel = model<ProviderWalletTransactionDocument>(
    "ProviderWalletTransaction",
    providerWalletTransactionSchema
);
