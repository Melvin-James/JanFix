import { Schema, model, type Document } from "mongoose";

export interface PlatformReleaseSettingsDocument extends Document {
    key: string;
    operationalSupportPercent: number;
    finalReleasePercent: number;
    createdAt: Date;
    updatedAt: Date;
}

const platformReleaseSettingsSchema = new Schema<PlatformReleaseSettingsDocument>(
    {
        key: {
            type: String,
            required: true,
            unique: true,
            default: "DEFAULT",
        },
        operationalSupportPercent: {
            type: Number,
            required: true,
            default: 20,
            min: 0,
            max: 100,
        },
        finalReleasePercent: {
            type: Number,
            required: true,
            default: 80,
            min: 0,
            max: 100,
        },
    },
    { timestamps: true }
);

export const PlatformReleaseSettingsModel = model<PlatformReleaseSettingsDocument>(
    "PlatformReleaseSettings",
    platformReleaseSettingsSchema
);
