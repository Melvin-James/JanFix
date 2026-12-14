import { Types, type PipelineStage } from "mongoose";
import { HttpStatusCode } from "../../../shared/enums/HttpStatusCode.ts";
import ApiError from "../../../shared/utils/apiError.ts";
import { IssueStatus } from "../../../domain/enums/IssueStatus.ts";
import { ProposalFundingType } from "../../../domain/enums/ProposalFundingType.ts";
import { ProposalStatus } from "../../../domain/enums/ProposalStatus.ts";
import type { ExecutionStatus } from "../../../domain/enums/ExecutionStatus.ts";
import type { PaginatedResult } from "../../../shared/types/Pagination.ts";
import { ProposalModel } from "../../../infrastructure/models/ProposalModel.ts";
import { ProviderWalletTransactionModel } from "../../../infrastructure/models/ProviderWalletTransactionModel.ts";
import {
    computeProjectReleaseState,
    toSafeIntPaise,
} from "../../../shared/utils/financialReporting.ts";
import type { ProviderProjectFinancialItemDTO } from "../../dto/provider/ProviderRevenueDTO.ts";

export interface ProviderProjectFinancialsFilters {
    search?: string | undefined;
    status?: string | undefined;
    fundingType?: string | undefined;
}

export class GetProviderProjectFinancialsUseCase {
    async execute(
        providerUserId: string,
        page = 1,
        pageSize = 10,
        filters?: ProviderProjectFinancialsFilters
    ): Promise<PaginatedResult<ProviderProjectFinancialItemDTO>> {
        if (!Types.ObjectId.isValid(providerUserId)) {
            throw new ApiError(HttpStatusCode.UNAUTHORIZED, "Invalid provider user ID.");
        }

        const safePage = Number.isInteger(page) && page > 0 ? page : 1;
        const safePageSize = Number.isInteger(pageSize) && pageSize > 0 ? Math.min(pageSize, 50) : 10;
        const skip = (safePage - 1) * safePageSize;
        const providerObjId = new Types.ObjectId(providerUserId);

        const matchStage: Record<string, unknown> = {
            "issueDoc._id": { $exists: true },
        };

        if (filters?.status && filters.status !== "ALL") {
            const upper = filters.status.toUpperCase();
            if (upper === "ACTIVE") {
                matchStage["issueDoc.status"] = {
                    $nin: [IssueStatus.RESOLVED, IssueStatus.COMPLETED],
                };
            } else if (upper === "COMPLETED") {
                matchStage["issueDoc.status"] = {
                    $in: [IssueStatus.RESOLVED, IssueStatus.COMPLETED],
                };
            } else if (Object.values(IssueStatus).includes(upper as IssueStatus)) {
                matchStage["issueDoc.status"] = upper;
            }
        }

        if (filters?.fundingType && filters.fundingType !== "ALL") {
            const upper = filters.fundingType.toUpperCase();
            if (Object.values(ProposalFundingType).includes(upper as ProposalFundingType)) {
                matchStage.effectiveFundingType = upper;
            }
        }

        if (filters?.search && filters.search.trim().length > 0) {
            const escaped = filters.search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            const regex = new RegExp(escaped, "i");
            matchStage.$or = [
                { "issueDoc.title": regex },
                { "issueDoc.location.city": regex },
                { "issueDoc.location.address": regex },
            ];
        }

        const pipeline: PipelineStage[] = [
            {
                $match: {
                    providerId: providerObjId,
                    status: ProposalStatus.SELECTED,
                },
            },
            {
                $lookup: {
                    from: "issues",
                    localField: "issueId",
                    foreignField: "_id",
                    as: "issueDoc",
                    pipeline: [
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
                            $project: {
                                title: 1,
                                status: 1,
                                selectedProposalId: 1,
                                proposalSelectedAt: 1,
                                createdAt: 1,
                                "location.city": 1,
                                "location.address": 1,
                                categoryName: "$catDoc.name",
                                fundingSnapshot: 1,
                                "executionDetails.executionStatus": 1,
                                "executionDetails.completionStatus": 1,
                            },
                        },
                    ],
                },
            },
            { $unwind: "$issueDoc" },
            {
                $addFields: {
                    effectiveFundingType: {
                        $ifNull: ["$issueDoc.fundingSnapshot.fundingType", "$fundingType"],
                    },
                },
            },
            { $match: matchStage },
            {
                $sort: {
                    "issueDoc.proposalSelectedAt": -1,
                    "issueDoc.createdAt": -1,
                    _id: -1,
                },
            },
            {
                $facet: {
                    items: [{ $skip: skip }, { $limit: safePageSize }],
                    totalCount: [{ $count: "count" }],
                },
            },
        ];

        const [agg] = await ProposalModel.aggregate<{
            items: Array<{
                _id: Types.ObjectId;
                issueId: Types.ObjectId;
                fundingType: ProposalFundingType;
                totalBudgetPaise: number;
                submittedAt: Date;
                effectiveFundingType: ProposalFundingType;
                issueDoc: {
                    _id: Types.ObjectId;
                    title: string;
                    status: IssueStatus;
                    proposalSelectedAt?: Date;
                    createdAt: Date;
                    location?: { city?: string; address?: string };
                    categoryName?: string;
                    fundingSnapshot?: {
                        fundingType: ProposalFundingType;
                        providerBudgetPaise: number;
                        platformFeeRatePercent: number;
                        platformFeePaise: number;
                        fundingTargetPaise: number;
                        amountRaisedPaise: number;
                        operationalSupportPercent?: number;
                        finalReleasePercent?: number;
                        operationalSupportPaise?: number;
                        finalReleasePaise?: number;
                        operationalSupportReleasedAt?: Date;
                        finalReleaseCreditedAt?: Date;
                        selectedAt: Date;
                    };
                    executionDetails?: {
                        executionStatus?: ExecutionStatus;
                        completionStatus?: "PENDING" | "APPROVED" | "REJECTED";
                    };
                };
            }>;
            totalCount: Array<{ count: number }>;
        }>(pipeline);

        const rawItems = agg?.items ?? [];
        const totalItems = agg?.totalCount?.[0]?.count ?? 0;

        const pageIssueIds = rawItems.map((r) => r.issueDoc._id);
        const txAgg =
            pageIssueIds.length > 0
                ? await ProviderWalletTransactionModel.aggregate<{
                    _id: { issueId: Types.ObjectId; type: "OPERATIONAL_SUPPORT" | "COMPLETION_RELEASE" };
                    totalPaise: number;
                }>([
                    {
                        $match: {
                            providerUserId: providerObjId,
                            issueId: { $in: pageIssueIds },
                            status: "COMPLETED",
                            direction: "CREDIT",
                        },
                    },
                    {
                        $group: {
                            _id: { issueId: "$issueId", type: "$type" },
                            totalPaise: { $sum: "$amountPaise" },
                        },
                    },
                ])
                : [];

        const txMap = new Map<string, { opPaise: number; compPaise: number }>();
        for (const row of txAgg) {
            const iid = row._id.issueId.toString();
            const curr = txMap.get(iid) ?? { opPaise: 0, compPaise: 0 };
            if (row._id.type === "OPERATIONAL_SUPPORT") curr.opPaise += toSafeIntPaise(row.totalPaise);
            if (row._id.type === "COMPLETION_RELEASE") curr.compPaise += toSafeIntPaise(row.totalPaise);
            txMap.set(iid, curr);
        }

        const items: ProviderProjectFinancialItemDTO[] = rawItems.map((row) => {
            const issue = row.issueDoc;
            const iid = issue._id.toString();
            const txSums = txMap.get(iid) ?? { opPaise: 0, compPaise: 0 };
            const snapshot = issue.fundingSnapshot;
            const isCommunity = row.effectiveFundingType === ProposalFundingType.COMMUNITY_FUNDING;

            const calc = computeProjectReleaseState({
                status: issue.status,
                completionStatus: issue.executionDetails?.completionStatus,
                fundingSnapshot: snapshot as never,
                completedOperationalPaise: txSums.opPaise,
                completedCompletionPaise: txSums.compPaise,
            });

            const selectedAtDate =
                snapshot?.selectedAt ?? issue.proposalSelectedAt ?? issue.createdAt;

            return {
                issueId: iid,
                proposalId: row._id.toString(),
                title: issue.title,
                categoryName: issue.categoryName,
                locationSummary: issue.location?.city || issue.location?.address,
                status: issue.status,
                executionStatus: issue.executionDetails?.executionStatus,
                completionStatus: issue.executionDetails?.completionStatus,
                fundingType: row.effectiveFundingType,
                selectedAt: selectedAtDate.toISOString(),
                selectedBudgetPaise: isCommunity
                    ? toSafeIntPaise(snapshot?.providerBudgetPaise ?? row.totalBudgetPaise)
                    : 0,
                operationalSupportAllocatedPaise: calc.operationalSupportAllocatedPaise,
                completionReleaseAllocatedPaise: calc.completionReleaseAllocatedPaise,
                operationalSupportCreditedPaise: calc.operationalSupportCreditedPaise,
                completionReleaseCreditedPaise: calc.completionReleaseCreditedPaise,
                totalCreditedPaise: calc.totalCreditedPaise,
                remainingExpectedPaise: calc.remainingTotalPaise,
                remainingEligiblePaise: calc.remainingEligiblePaise,
                awaitingCompletionApprovalPaise: calc.awaitingCompletionApprovalPaise,
                notYetEligiblePaise: calc.notYetEligiblePaise,
                operationalStage: calc.operationalStage,
                completionStage: calc.completionStage,
                hasReconciliationAnomaly: calc.reconciliationWarnings.length > 0,
                reconciliationWarnings: calc.reconciliationWarnings,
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
