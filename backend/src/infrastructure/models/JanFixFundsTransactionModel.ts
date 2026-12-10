import { Schema, model, type Document, Types } from "mongoose";

export type JanFixFundsTxType = "CONTRIBUTION_RECEIVED" | "CONTRIBUTION_REVERSAL";
export type JanFixFundsTxDirection = "CREDIT" | "DEBIT";
export type JanFixFundsTxStatus = "POSTED";

export interface JanFixFundsTransactionDocument extends Document<Types.ObjectId> {
    issueId: Types.ObjectId;
    donationId: Types.ObjectId;
    type: JanFixFundsTxType;
    direction: JanFixFundsTxDirection;
    amountPaise: number;
    currency: string;
    status: JanFixFundsTxStatus;
    description: string;
    referenceId: string;
    createdAt: Date;
    updatedAt: Date;
}

const janFixFundsTransactionSchema = new Schema<JanFixFundsTransactionDocument>(
    {
        issueId: {
            type: Schema.Types.ObjectId,
            ref: "Issue",
            required: true,
            index: true,
        },
        donationId: {
            type: Schema.Types.ObjectId,
            ref: "Donation",
            required: true,
            unique: true,
        },
        type: {
            type: String,
            enum: ["CONTRIBUTION_RECEIVED", "CONTRIBUTION_REVERSAL"],
            default: "CONTRIBUTION_RECEIVED",
            required: true,
        },
        direction: {
            type: String,
            enum: ["CREDIT", "DEBIT"],
            default: "CREDIT",
            required: true,
        },
        amountPaise: {
            type: Number,
            required: true,
            min: 1,
        },
        currency: {
            type: String,
            required: true,
            default: "inr",
            lowercase: true,
        },
        status: {
            type: String,
            enum: ["POSTED"],
            default: "POSTED",
            required: true,
        },
        description: {
            type: String,
            required: true,
            trim: true,
            maxlength: 500,
        },
        referenceId: {
            type: String,
            required: true,
            trim: true,
        },
    },
    { timestamps: true }
);

janFixFundsTransactionSchema.index({ issueId: 1, createdAt: -1 });
janFixFundsTransactionSchema.index({ createdAt: -1 });

export const JanFixFundsTransactionModel = model<JanFixFundsTransactionDocument>(
    "JanFixFundsTransaction",
    janFixFundsTransactionSchema
);
