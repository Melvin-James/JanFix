import { Schema, model, type Document } from "mongoose";

export interface JanFixFundsAccountDocument extends Document {
    key: string;
    balancePaise: number;
    totalContributionCreditsPaise: number;
    totalReversalsPaise: number;
    currency: string;
    createdAt: Date;
    updatedAt: Date;
}

const janFixFundsAccountSchema = new Schema<JanFixFundsAccountDocument>(
    {
        key: {
            type: String,
            required: true,
            unique: true,
            default: "DEFAULT",
        },
        balancePaise: {
            type: Number,
            required: true,
            default: 0,
            min: 0,
        },
        totalContributionCreditsPaise: {
            type: Number,
            required: true,
            default: 0,
            min: 0,
        },
        totalReversalsPaise: {
            type: Number,
            required: true,
            default: 0,
            min: 0,
        },
        currency: {
            type: String,
            required: true,
            default: "inr",
            lowercase: true,
        },
    },
    { timestamps: true }
);

export const JanFixFundsAccountModel = model<JanFixFundsAccountDocument>(
    "JanFixFundsAccount",
    janFixFundsAccountSchema
);
