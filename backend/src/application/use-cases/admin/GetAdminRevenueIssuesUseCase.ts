import { Types, type PipelineStage } from "mongoose";
import { IssueStatus } from "../../../domain/enums/IssueStatus.ts";
import { ProposalFundingType } from "../../../domain/enums/ProposalFundingType.ts";
import type { PaginatedResult } from "../../../shared/types/Pagination.ts";
import { IssueModel } from "../../../infrastructure/models/IssueModel.ts";
import {
    EARNED_FEE_ISSUE_STATUSES,
    resolveKolkataDateRange,
    toSafeIntPaise,
    type FeeRecognitionStatus,
    type ReversalStatus,
} from "../../../shared/utils/financialReporting.ts";
import type { AdminRevenueIssueItemDTO } from "../../dto/admin/AdminRevenueDTO.ts";

export interface AdminRevenueIssuesFilters {
    search?: string | undefined;
    rangePreset?: string | undefined;
    startDate?: string | undefined;
    endDate?: string | undefined;
    fundingType?: string | undefined;
    issueStatus?: string | undefined;
    recognitionStatus?: string | undefined;
    reversalStatus?: string | undefined;
    now?: Date | undefined;
}

export class GetAdminRevenueIssuesUseCase {
    async execute(
        page = 1,
        pageSize = 10,
        filters?: AdminRevenueIssuesFilters
    ): Promise<PaginatedResult<AdminRevenueIssueItemDTO>> {
        const safePage = Number.isInteger(page) && page > 0 ? page : 1;
        const safePageSize = Number.isInteger(pageSize) && pageSize > 0 ? Math.min(pageSize, 50) : 10;
        const skip = (safePage - 1) * safePageSize;

        const range = resolveKolkataDateRange(
            {
                rangePreset: filters?.rangePreset,
                startDate: filters?.startDate,
                endDate: filters?.endDate,
            },
            filters?.now ?? new Date()
        );

        const baseMatch: Record<string, unknown> = {
            selectedProposalId: { $exists: true, $ne: null },
        };

        if (filters?.fundingType && filters.fundingType !== "ALL") {
            const f = filters.fundingType.toUpperCase();
            if (Object.values(ProposalFundingType).includes(f as ProposalFundingType)) {
                baseMatch["fundingSnapshot.fundingType"] = f;
            }
        }

        if (filters?.issueStatus && filters.issueStatus !== "ALL") {
            const st = filters.issueStatus.toUpperCase();
            if (Object.values(IssueStatus).includes(st as IssueStatus)) {
                baseMatch.status = st;
            }
        }

        const pipeline: PipelineStage[] = [
            { $match: baseMatch },
            {
                $addFields: {
                    computedFundingType: {
                        $ifNull: [
                            "$fundingSnapshot.fundingType",
                            ProposalFundingType.NGO_OWN_FUNDING,
                        ],
                    },
                    computedRecognitionStatus: {
                        $cond: [
                            {
                                $ne: [
                                    "$fundingSnapshot.fundingType",
                                    ProposalFundingType.COMMUNITY_FUNDING,
                                ],
                            },
                            "NOT_APPLICABLE",
                            {
                                $cond: [
                                    { $in: ["$status", [...EARNED_FEE_ISSUE_STATUSES]] },
                                    "EARNED",
                                    {
                                        $cond: [
                                            { $eq: ["$status", IssueStatus.FUNDRAISING] },
                                            "POTENTIAL",
                                            "NOT_APPLICABLE",
                                        ],
                                    },
                                ],
                            },
                        ],
                    },
                    computedRecognitionDate: {
                        $cond: [
                            {
                                $and: [
                                    {
                                        $eq: [
                                            "$fundingSnapshot.fundingType",
                                            ProposalFundingType.COMMUNITY_FUNDING,
                                        ],
                                    },
                                    { $in: ["$status", [...EARNED_FEE_ISSUE_STATUSES]] },
                                ],
                            },
                            {
                                $ifNull: [
                                    "$goalReachedAt",
                                    { $ifNull: ["$fundingSnapshot.selectedAt", "$createdAt"] },
                                ],
                            },
                            { $ifNull: ["$fundingSnapshot.selectedAt", "$createdAt"] },
                        ],
                    },
                    computedUsedFallbackDate: {
                        $and: [
                            {
                                $eq: [
                                    "$fundingSnapshot.fundingType",
                                    ProposalFundingType.COMMUNITY_FUNDING,
                                ],
                            },
                            { $in: ["$status", [...EARNED_FEE_ISSUE_STATUSES]] },
                            {
                                $or: [
                                    { $eq: [{ $type: "$goalReachedAt" }, "missing"] },
                                    { $eq: ["$goalReachedAt", null] },
                                ],
                            },
                        ],
                    },
                    computedReversalStatus: "NONE",
                },
            },
        ];

        const postFilter: Record<string, unknown> = {};
        if (filters?.recognitionStatus && filters.recognitionStatus !== "ALL") {
            const rec = filters.recognitionStatus.toUpperCase();
            if (rec === "EARNED" || rec === "POTENTIAL" || rec === "NOT_APPLICABLE") {
                postFilter.computedRecognitionStatus = rec;
            }
        }
        if (filters?.reversalStatus && filters.reversalStatus !== "ALL") {
            const rev = filters.reversalStatus.toUpperCase();
            if (rev === "NONE" || rev === "REVERSED") {
                postFilter.computedReversalStatus = rev;
            }
        }
        if (range.startDate || range.endDate) {
            const dateRange: Record<string, Date> = {};
            if (range.startDate) dateRange.$gte = range.startDate;
            if (range.endDate) dateRange.$lte = range.endDate;
            postFilter.computedRecognitionDate = dateRange;
        }
        if (Object.keys(postFilter).length > 0) {
            pipeline.push({ $match: postFilter });
        }

        pipeline.push(
            {
                $lookup: {
                    from: "categories",
                    localField: "category",
                    foreignField: "_id",
                    as: "catDoc",
                    pipeline: [{ $project: { name: 1 } }],
                },
            },
            { $unwind: { path: "$catDoc", preserveNullAndEmptyArrays: true } },
            {
                $lookup: {
                    from: "proposals",
                    localField: "selectedProposalId",
                    foreignField: "_id",
                    as: "proposalDoc",
                    pipeline: [{ $project: { providerId: 1, providerType: 1 } }],
                },
            },
            { $unwind: { path: "$proposalDoc", preserveNullAndEmptyArrays: true } },
            {
                $lookup: {
                    from: "users",
                    localField: "proposalDoc.providerId",
                    foreignField: "_id",
                    as: "providerDoc",
                    pipeline: [
                        {
                            $project: {
                                fullName: 1,
                                "providerProfile.identity.providerName": 1,
                                "providerProfile.identity.providerType": 1,
                            },
                        },
                    ],
                },
            },
            { $unwind: { path: "$providerDoc", preserveNullAndEmptyArrays: true } }
        );

        if (filters?.search && filters.search.trim().length > 0) {
            const trimmed = filters.search.trim();
            const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            const regex = new RegExp(escaped, "i");
            const orConds: Record<string, unknown>[] = [
                { title: regex },
                { "location.city": regex },
                { "location.address": regex },
                { "providerDoc.fullName": regex },
                { "providerDoc.providerProfile.identity.providerName": regex },
            ];
            if (Types.ObjectId.isValid(trimmed)) {
                orConds.push({ _id: new Types.ObjectId(trimmed) });
            }
            pipeline.push({ $match: { $or: orConds } });
        }

        pipeline.push(
            { $sort: { computedRecognitionDate: -1, _id: -1 } },
            {
                $facet: {
                    items: [{ $skip: skip }, { $limit: safePageSize }],
                    totalCount: [{ $count: "count" }],
                },
            }
        );

        const [agg] = await IssueModel.aggregate<{
            items: Array<{
                _id: Types.ObjectId;
                title: string;
                status: IssueStatus;
                location?: { city?: string; address?: string };
                catDoc?: { name?: string };
                fundingSnapshot?: {
                    fundingType?: ProposalFundingType;
                    providerBudgetPaise?: number;
                    platformFeeRatePercent?: number;
                    platformFeePaise?: number;
                    fundingTargetPaise?: number;
                    amountRaisedPaise?: number;
                };
                computedFundingType: ProposalFundingType;
                computedRecognitionStatus: FeeRecognitionStatus;
                computedRecognitionDate?: Date;
                computedUsedFallbackDate: boolean;
                computedReversalStatus: ReversalStatus;
                proposalDoc?: {
                    providerId?: Types.ObjectId;
                    providerType?: string;
                };
                providerDoc?: {
                    fullName?: string;
                    providerProfile?: {
                        identity?: {
                            providerName?: string;
                            providerType?: string;
                        };
                    };
                };
            }>;
            totalCount: Array<{ count: number }>;
        }>(pipeline);

        const rawItems = agg?.items ?? [];
        const totalItems = agg?.totalCount?.[0]?.count ?? 0;

        const items: AdminRevenueIssueItemDTO[] = rawItems.map((doc) => {
            const isCommunity = doc.computedFundingType === ProposalFundingType.COMMUNITY_FUNDING;
            const provId = doc.proposalDoc?.providerId?.toString();
            const providerDisplayName =
                doc.providerDoc?.providerProfile?.identity?.providerName ||
                doc.providerDoc?.fullName ||
                "Service Provider";

            return {
                issueId: doc._id.toString(),
                title: doc.title,
                categoryName: doc.catDoc?.name,
                locationSummary: doc.location?.city || doc.location?.address,
                status: doc.status,
                fundingType: doc.computedFundingType,
                ...(provId
                    ? {
                        selectedProvider: {
                            id: provId,
                            displayName: providerDisplayName,
                            providerType:
                                doc.providerDoc?.providerProfile?.identity?.providerType ||
                                doc.proposalDoc?.providerType,
                        },
                    }
                    : {}),
                providerBudgetPaise: isCommunity
                    ? toSafeIntPaise(doc.fundingSnapshot?.providerBudgetPaise)
                    : 0,
                platformFeeRatePercent: isCommunity
                    ? doc.fundingSnapshot?.platformFeeRatePercent ?? 5
                    : 0,
                platformFeePaise: isCommunity
                    ? toSafeIntPaise(doc.fundingSnapshot?.platformFeePaise)
                    : 0,
                fundingTargetPaise: isCommunity
                    ? toSafeIntPaise(doc.fundingSnapshot?.fundingTargetPaise)
                    : 0,
                amountRaisedPaise: isCommunity
                    ? toSafeIntPaise(doc.fundingSnapshot?.amountRaisedPaise)
                    : 0,
                feeRecognitionStatus: doc.computedRecognitionStatus,
                recognitionDate: doc.computedRecognitionDate?.toISOString(),
                usedFallbackDate: Boolean(doc.computedUsedFallbackDate),
                reversalStatus: doc.computedReversalStatus,
                recordedFeeReversalPaise: 0,
            };
        });

        return {
            items,
            pagination: {
                page: safePage,
                pageSize: safePageSize,
                totalItems,
                totalPages: totalItems === 0 ? 0 : Math.ceil(totalItems / safePageSize),
            },
        };
    }
}
