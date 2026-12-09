import { PlatformReleaseSettingsModel } from "../models/PlatformReleaseSettingsModel.ts";

export interface ReleaseSplitSettings {
    operationalSupportPercent: number;
    finalReleasePercent: number;
}

export class PlatformReleaseSettingsRepository {
    async getReleaseSplit(): Promise<ReleaseSplitSettings> {
        const doc = await PlatformReleaseSettingsModel.findOne({ key: "DEFAULT" }).lean();
        if (!doc) {
            return {
                operationalSupportPercent: 20,
                finalReleasePercent: 80,
            };
        }
        return {
            operationalSupportPercent: doc.operationalSupportPercent,
            finalReleasePercent: doc.finalReleasePercent,
        };
    }

    async updateReleaseSplit(
        operationalSupportPercent: number,
        finalReleasePercent: number
    ): Promise<ReleaseSplitSettings> {
        if (
            !Number.isFinite(operationalSupportPercent) ||
            !Number.isFinite(finalReleasePercent) ||
            operationalSupportPercent < 0 ||
            finalReleasePercent < 0 ||
            operationalSupportPercent + finalReleasePercent !== 100
        ) {
            throw new Error("Operational support and final release percentages must be non-negative and sum to 100.");
        }

        const doc = await PlatformReleaseSettingsModel.findOneAndUpdate(
            { key: "DEFAULT" },
            {
                $set: {
                    operationalSupportPercent,
                    finalReleasePercent,
                },
            },
            { upsert: true, returnDocument: "after" }
        );

        return {
            operationalSupportPercent: doc.operationalSupportPercent,
            finalReleasePercent: doc.finalReleasePercent,
        };
    }
}
