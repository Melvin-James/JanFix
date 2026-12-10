import { Schema, model, type Document, Types } from "mongoose";

export interface FundReleaseConfigurationDocument extends Document<Types.ObjectId> {
    operationalSupportPercent: number;
    finalReleasePercent: number;
    effectiveFrom: Date;
    effectiveTo: Date | null;
    migratedFromLegacy?: boolean;
    createdBy?: Types.ObjectId;
    createdAt: Date;
    updatedAt: Date;
}

const fundReleaseConfigurationSchema = new Schema<FundReleaseConfigurationDocument>(
    {
        operationalSupportPercent: {
            type: Number,
            required: true,
            min: 0,
            max: 100,
        },
        finalReleasePercent: {
            type: Number,
            required: true,
            min: 0,
            max: 100,
        },
        effectiveFrom: {
            type: Date,
            required: true,
        },
        effectiveTo: {
            type: Date,
            default: null,
        },
        migratedFromLegacy: {
            type: Boolean,
            default: false,
        },
        createdBy: {
            type: Schema.Types.ObjectId,
            ref: "User",
        },
    },
    { timestamps: true }
);

fundReleaseConfigurationSchema.index({ effectiveFrom: 1, effectiveTo: 1 });

export const FundReleaseConfigurationModel = model<FundReleaseConfigurationDocument>(
    "FundReleaseConfiguration",
    fundReleaseConfigurationSchema
);
