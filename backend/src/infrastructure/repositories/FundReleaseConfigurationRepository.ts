import mongoose, { Types, type ClientSession } from "mongoose";
import { FundReleaseConfigurationModel } from "../models/FundReleaseConfigurationModel.ts";
import { PlatformReleaseSettingsModel } from "../models/PlatformReleaseSettingsModel.ts";
import ApiError from "../../shared/utils/apiError.ts";
import { HttpStatusCode } from "../../shared/enums/HttpStatusCode.ts";

export interface FundReleaseConfigDTO {
    id: string;
    operationalSupportPercent: number;
    finalReleasePercent: number;
    effectiveFrom: string;
    effectiveTo: string | null;
    status: "ACTIVE" | "SCHEDULED" | "EXPIRED";
    createdAt: string;
}

export interface CreateFundReleaseConfigInput {
    operationalSupportPercent: number;
    finalReleasePercent: number;
    effectiveFrom: string; // YYYY-MM-DD
    effectiveTo: string;   // YYYY-MM-DD
    createdBy: string;
}

export function parseUtcStartOfDay(dateStr: string): Date {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
        throw new ApiError(HttpStatusCode.BAD_REQUEST, "Invalid date format. Use YYYY-MM-DD.");
    }
    const d = new Date(`${dateStr}T00:00:00.000Z`);
    if (Number.isNaN(d.getTime())) {
        throw new ApiError(HttpStatusCode.BAD_REQUEST, "Invalid date value.");
    }
    return d;
}

export function parseUtcEndOfDay(dateStr: string): Date {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
        throw new ApiError(HttpStatusCode.BAD_REQUEST, "Invalid date format. Use YYYY-MM-DD.");
    }
    const d = new Date(`${dateStr}T23:59:59.999Z`);
    if (Number.isNaN(d.getTime())) {
        throw new ApiError(HttpStatusCode.BAD_REQUEST, "Invalid date value.");
    }
    return d;
}

function toStatus(from: Date, to: Date | null, now: Date): "ACTIVE" | "SCHEDULED" | "EXPIRED" {
    if (now < from) return "SCHEDULED";
    if (to && now > to) return "EXPIRED";
    return "ACTIVE";
}

export class FundReleaseConfigurationRepository {
    async ensureMigrated(session?: ClientSession): Promise<void> {
        const count = await FundReleaseConfigurationModel.countDocuments({}, session ? { session } : undefined);
        if (count > 0) return;

        const legacy = await PlatformReleaseSettingsModel.findOne({ key: "DEFAULT" })
            .session(session ?? null)
            .lean();

        const opPercent = legacy?.operationalSupportPercent ?? 20;
        const finPercent = legacy?.finalReleasePercent ?? 80;
        const legacyDate = legacy?.createdAt ? new Date(legacy.createdAt) : new Date("2026-01-01T00:00:00.000Z");
        legacyDate.setUTCHours(0, 0, 0, 0);

        await FundReleaseConfigurationModel.create(
            [
                {
                    operationalSupportPercent: opPercent,
                    finalReleasePercent: finPercent,
                    effectiveFrom: legacyDate,
                    effectiveTo: null,
                    migratedFromLegacy: true,
                },
            ],
            session ? { session } : undefined
        );
    }

    async findApplicableForTimestamp(timestamp: Date) {
        await this.ensureMigrated();
        const doc = await FundReleaseConfigurationModel.findOne({
            effectiveFrom: { $lte: timestamp },
            $or: [{ effectiveTo: null }, { effectiveTo: { $gte: timestamp } }],
        })
            .sort({ effectiveFrom: -1 })
            .lean();

        return doc;
    }

    async getOverview(now: Date = new Date()) {
        await this.ensureMigrated();
        const docs = await FundReleaseConfigurationModel.find({})
            .sort({ effectiveFrom: -1 })
            .lean();

        const mapped: FundReleaseConfigDTO[] = docs.map((d) => ({
            id: d._id.toString(),
            operationalSupportPercent: d.operationalSupportPercent,
            finalReleasePercent: d.finalReleasePercent,
            effectiveFrom: d.effectiveFrom.toISOString(),
            effectiveTo: d.effectiveTo ? d.effectiveTo.toISOString() : null,
            status: toStatus(d.effectiveFrom, d.effectiveTo, now),
            createdAt: d.createdAt.toISOString(),
        }));

        const current = mapped.find((c) => c.status === "ACTIVE") || null;
        const upcoming = mapped
            .filter((c) => c.status === "SCHEDULED")
            .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))[0] || null;

        const finiteEndDates = docs
            .filter((d) => d.effectiveTo !== null)
            .map((d) => d.effectiveTo!.getTime());
        const latestEndDate =
            finiteEndDates.length > 0
                ? new Date(Math.max(...finiteEndDates)).toISOString()
                : null;

        return {
            current,
            upcoming,
            latestEndDate,
            history: mapped,
        };
    }

    async createVersion(input: CreateFundReleaseConfigInput): Promise<FundReleaseConfigDTO> {
        const { operationalSupportPercent, finalReleasePercent, effectiveFrom, effectiveTo, createdBy } = input;

        if (
            !Number.isInteger(operationalSupportPercent) ||
            !Number.isInteger(finalReleasePercent) ||
            operationalSupportPercent < 0 ||
            operationalSupportPercent > 100 ||
            finalReleasePercent < 0 ||
            finalReleasePercent > 100 ||
            operationalSupportPercent + finalReleasePercent !== 100
        ) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                "Operational and completion percentages must be integers between 0 and 100 summing to 100."
            );
        }

        const fromDate = parseUtcStartOfDay(effectiveFrom);
        const toDate = parseUtcEndOfDay(effectiveTo);

        if (toDate < fromDate) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                "Effective To date must be on or after Effective From date."
            );
        }

        const todayStart = new Date();
        todayStart.setUTCHours(0, 0, 0, 0);
        if (fromDate < todayStart) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                "Effective From date cannot be in the past."
            );
        }

        const session = await mongoose.startSession();
        let createdDoc;

        try {
            session.startTransaction();
            await this.ensureMigrated(session);

            // Check if there is an open-ended configuration to close
            const openEnded = await FundReleaseConfigurationModel.findOne({
                effectiveTo: null,
            }).session(session);

            if (openEnded) {
                if (fromDate <= openEnded.effectiveFrom) {
                    throw new ApiError(
                        HttpStatusCode.BAD_REQUEST,
                        "Effective From date must be after the current configuration's start date."
                    );
                }
                const closedEndDate = new Date(fromDate.getTime() - 1);
                openEnded.effectiveTo = closedEndDate;
                await openEnded.save({ session });
            }

            // Check for any overlap with existing finite-range configurations
            const overlapping = await FundReleaseConfigurationModel.findOne({
                effectiveFrom: { $lte: toDate },
                $or: [{ effectiveTo: null }, { effectiveTo: { $gte: fromDate } }],
            }).session(session);

            if (overlapping) {
                throw new ApiError(
                    HttpStatusCode.CONFLICT,
                    "The selected effective date range overlaps with an existing release configuration."
                );
            }

            const [inserted] = await FundReleaseConfigurationModel.create(
                [
                    {
                        operationalSupportPercent,
                        finalReleasePercent,
                        effectiveFrom: fromDate,
                        effectiveTo: toDate,
                        createdBy: new Types.ObjectId(createdBy),
                    },
                ],
                { session }
            );
            if (!inserted) {
                throw new ApiError(
                    HttpStatusCode.INTERNAL_SERVER_ERROR,
                    "Failed to create fund release configuration."
                );
            }
            createdDoc = inserted;
            await session.commitTransaction();
        } catch (err) {
            await session.abortTransaction();
            throw err;
        } finally {
            session.endSession();
        }

        const now = new Date();
        return {
            id: createdDoc._id.toString(),
            operationalSupportPercent: createdDoc.operationalSupportPercent,
            finalReleasePercent: createdDoc.finalReleasePercent,
            effectiveFrom: createdDoc.effectiveFrom.toISOString(),
            effectiveTo: createdDoc.effectiveTo ? createdDoc.effectiveTo.toISOString() : null,
            status: toStatus(createdDoc.effectiveFrom, createdDoc.effectiveTo, now),
            createdAt: createdDoc.createdAt.toISOString(),
        };
    }
}
