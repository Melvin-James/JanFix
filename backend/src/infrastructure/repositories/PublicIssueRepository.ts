import { Types, type QueryFilter } from "mongoose";
import type {
    IPublicIssueRepository,
    PublicMapQueryFilters,
    PublicMapQueryResult,
    PublicMapRawRecord,
} from "../../domain/interface/IPublicIssueRepository.ts";
import { IssueStatus } from "../../domain/enums/IssueStatus.ts";
import { IssueVisibility } from "../../domain/enums/IssueVisibility.ts";
import {
    PUBLIC_STATUS_GROUPS,
    PUBLIC_VISIBLE_ISSUE_STATUSES,
} from "../../domain/policies/publicIssuePolicy.ts";
import type { PublicMapSummaryDTO } from "../../application/dto/issue/PublicMapIssueDTO.ts";
import type { PublicIssueStatsDTO } from "../../application/dto/issue/PublicIssueStatsDTO.ts";
import { IssueModel, type IssueDocument } from "../models/IssueModel.ts";

type IssueFilter = QueryFilter<IssueDocument>;

const DEFAULT_MAP_LIMIT = 200;
const MAX_MAP_LIMIT = 500;

function buildValidCoordinatesMatch(): Record<string, unknown> {
    return {
        "location.coordinates.latitude": { $type: "number", $gte: -90, $lte: 90 },
        "location.coordinates.longitude": { $type: "number", $gte: -180, $lte: 180 },
        $nor: [
            {
                "location.coordinates.latitude": 0,
                "location.coordinates.longitude": 0,
            },
        ],
    };
}

function summarizeStatusRows(rows: Array<{ _id: IssueStatus; count: number }>): PublicMapSummaryDTO {
    const countsByStatus = new Map<IssueStatus, number>();
    for (const row of rows) {
        countsByStatus.set(row._id, row.count);
    }

    const sumStatuses = (statuses: readonly IssueStatus[]): number =>
        statuses.reduce((acc, status) => acc + (countsByStatus.get(status) ?? 0), 0);

    const reported = sumStatuses(PUBLIC_STATUS_GROUPS.REPORTED);
    const verified = sumStatuses(PUBLIC_STATUS_GROUPS.VERIFIED);
    const inProgress = sumStatuses(PUBLIC_STATUS_GROUPS.IN_PROGRESS);
    const resolved = sumStatuses(PUBLIC_STATUS_GROUPS.RESOLVED);

    return {
        total: reported + verified + inProgress + resolved,
        reported,
        verified,
        inProgress,
        resolved,
    };
}

export class PublicIssueRepository implements IPublicIssueRepository {
    async findPublicMapIssues(filters?: PublicMapQueryFilters): Promise<PublicMapQueryResult> {
        const rawLimit = filters?.limit;
        const safeLimit =
            typeof rawLimit === "number" && Number.isInteger(rawLimit) && rawLimit > 0
                ? Math.min(rawLimit, MAX_MAP_LIMIT)
                : DEFAULT_MAP_LIMIT;

        const basePublicMapMatch: IssueFilter = {
            visibility: IssueVisibility.PUBLIC,
            status: { $in: [...PUBLIC_VISIBLE_ISSUE_STATUSES] },
            ...buildValidCoordinatesMatch(),
        };

        const andConditions: Record<string, unknown>[] = [basePublicMapMatch];

        if (filters?.statusGroup && filters.statusGroup !== "ALL") {
            const allowedStatuses = PUBLIC_STATUS_GROUPS[filters.statusGroup];
            if (allowedStatuses) {
                andConditions.push({ status: { $in: [...allowedStatuses] } });
            }
        }

        if (filters?.category && filters.category !== "ALL") {
            if (Types.ObjectId.isValid(filters.category)) {
                andConditions.push({ category: new Types.ObjectId(filters.category) });
            } else {
                // Non-matching invalid category filter should safely return zero filtered records
                const summaryRows = await IssueModel.aggregate<{ _id: IssueStatus; count: number }>([
                    { $match: basePublicMapMatch },
                    { $group: { _id: "$status", count: { $sum: 1 } } },
                ]);
                return {
                    records: [],
                    totalMatching: 0,
                    summary: summarizeStatusRows(summaryRows),
                };
            }
        }

        const filteredMatch: IssueFilter =
            andConditions.length === 1 ? basePublicMapMatch : { $and: andConditions };

        const [docs, totalMatching, summaryRows] = await Promise.all([
            IssueModel.find(filteredMatch)
                .select(
                    "_id title category visibility status location.coordinates location.locality location.city isCommunityIssue createdAt updatedAt"
                )
                .populate("category", "name")
                .sort({ updatedAt: -1, createdAt: -1, _id: -1 })
                .limit(safeLimit)
                .lean(),
            IssueModel.countDocuments(filteredMatch),
            IssueModel.aggregate<{ _id: IssueStatus; count: number }>([
                { $match: basePublicMapMatch },
                { $group: { _id: "$status", count: { $sum: 1 } } },
            ]),
        ]);

        const records: PublicMapRawRecord[] = docs.map((doc) => {
            const rawCat = doc.category as unknown as
                | { _id?: Types.ObjectId; name?: string }
                | Types.ObjectId
                | undefined;

            const categoryId =
                rawCat && typeof rawCat === "object" && "_id" in rawCat && rawCat._id
                    ? rawCat._id.toString()
                    : rawCat
                    ? rawCat.toString()
                    : "";

            const categoryName =
                rawCat && typeof rawCat === "object" && "name" in rawCat && typeof rawCat.name === "string"
                    ? rawCat.name
                    : "Civic Issue";

            return {
                id: doc._id.toString(),
                title: doc.title,
                categoryId,
                categoryName,
                visibility: doc.visibility,
                status: doc.status,
                coordinates: {
                    latitude: doc.location?.coordinates?.latitude,
                    longitude: doc.location?.coordinates?.longitude,
                },
                locality: doc.location?.locality,
                city: doc.location?.city,
                isCommunityIssue: Boolean(doc.isCommunityIssue),
                createdAt: doc.createdAt,
                updatedAt: doc.updatedAt,
            };
        });

        return {
            records,
            totalMatching,
            summary: summarizeStatusRows(summaryRows),
        };
    }

    async getPublicIssueStats(): Promise<PublicIssueStatsDTO> {
        const basePublicStatsMatch = {
            visibility: IssueVisibility.PUBLIC,
            status: { $in: [...PUBLIC_VISIBLE_ISSUE_STATUSES] },
        };

        const [facetResult] = await IssueModel.aggregate<{
            byStatus: Array<{ _id: IssueStatus; count: number }>;
            communityActivities: Array<{ count: number }>;
            mappableIssues: Array<{ count: number }>;
        }>([
            { $match: basePublicStatsMatch },
            {
                $facet: {
                    byStatus: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
                    communityActivities: [
                        { $match: { isCommunityIssue: true } },
                        { $count: "count" },
                    ],
                    mappableIssues: [
                        { $match: buildValidCoordinatesMatch() },
                        { $count: "count" },
                    ],
                },
            },
        ]);

        const summary = summarizeStatusRows(facetResult?.byStatus ?? []);
        const communityActivitiesCount = facetResult?.communityActivities?.[0]?.count ?? 0;
        const mappableIssuesCount = facetResult?.mappableIssues?.[0]?.count ?? 0;

        return {
            publicIssuesReported: summary.total,
            reportedCount: summary.reported,
            verifiedCount: summary.verified,
            inProgressCount: summary.inProgress,
            resolvedCount: summary.resolved,
            communityActivitiesCount,
            mappableIssuesCount,
        };
    }
}
