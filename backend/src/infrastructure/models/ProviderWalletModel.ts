import { Schema, model, type Document, Types } from "mongoose";

export interface ProviderWalletDocument extends Document<Types.ObjectId> {
    providerUserId: Types.ObjectId;
    balancePaise: number;
    totalCreditedPaise: number;
    createdAt: Date;
    updatedAt: Date;
}

const providerWalletSchema = new Schema<ProviderWalletDocument>(
    {
        providerUserId: {
            type: Schema.Types.ObjectId,
            ref: "User",
            required: true,
            unique: true,
            index: true,
        },
        balancePaise: {
            type: Number,
            required: true,
            default: 0,
            min: 0,
        },
        totalCreditedPaise: {
            type: Number,
            required: true,
            default: 0,
            min: 0,
        },
    },
    { timestamps: true }
);

export const ProviderWalletModel = model<ProviderWalletDocument>(
    "ProviderWallet",
    providerWalletSchema
);
