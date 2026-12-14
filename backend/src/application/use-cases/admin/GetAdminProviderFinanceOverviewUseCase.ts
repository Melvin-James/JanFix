import { Types, type PipelineStage } from "mongoose";
import type { IssueStatus } from "../../../domain/enums/IssueStatus.ts";
import { ProposalFundingType } from "../../../domain/enums/ProposalFundingType.ts";
import { ProposalStatus } from "../../../domain/enums/ProposalStatus.ts";
import type { PaginatedResult } from "../../../shared/types/Pagination.ts";
import { ProposalModel } from "../../../infrastructure/models/ProposalModel.ts";
import { ProviderWalletModel } from "../../../infrastructure/models/ProviderWalletModel.ts";
import { ProviderWalletTransactionModel } from "../../../infrastructure/models/ProviderWalletTransactionModel.ts";
import {
    computeProjectReleaseState,
    reconcileProviderWallet,
    toSafeIntPaise,
} from "../../../shared/utils/financialReporting.ts";
import type { AdminProviderFinanceOverviewItemDTO } from "../../dto/admin/AdminRevenueDTO.ts";

export interface AdminProviderFinanceFilters {
    search?: string | undefined;
}

export class GetAdminProviderFinanceOverviewUseCase {
    async execute(
        page = 1,
        pageSize = 10,
        filters?: AdminProviderFinanceFilters
    ): Promise<PaginatedResult<AdminProviderFinanceOverviewItemDTO>> {
        const safePage = Number.isInteger(page) && page > 0 ? page : 1;
        const safePageSize = Number.isInteger(pageSize) && pageSize > 0 ? Math.min(pageSize, 50) : 10;
        const skip = (safePage - 1) * safePageSize;

        const pipeline: PipelineStage[] = [
            { $match: { status: ProposalStatus.SELECTED } },
            {
                $lookup: {
                    from: "issues",
                    localField: "issueId",
                    foreignField: "_id",
                    as: "issueDoc",
                    pipeline: [
                        {
                            $project: {
                                title: 1,
                                status: 1,
                                fundingSnapshot: 1,
                                "executionDetails.completionStatus": 1,
                            },
                        },
                    ],
                },
            },
            { $unwind: "$issueDoc" },
            {
                $group: {
                    _id: "$providerId",
                    selectedProjectCount: { $sum: 1 },
                    projects: {
                        $push: {
                            issueId: "$issueId",
                            status: "$issueDoc.status",
                            fundingType: {
                                $ifNull: ["$issueDoc.fundingSnapshot.fundingType", "$fundingType"],
                            },
                            budgetPaise: {
                                $ifNull: [
                                    "$issueDoc.fundingSnapshot.providerBudgetPaise",
                                    "$totalBudgetPaise",
                                ],
                            },
                            fundingSnapshot: "$issueDoc.fundingSnapshot",
                            completionStatus: "$issueDoc.executionDetails.completionStatus",
                        },
                    },
                },
            },
            {
                $lookup: {
                    from: "users",
                    localField: "_id",
                    foreignField: "_id",
                    as: "userDoc",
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
            { $unwind: { path: "$userDoc", preserveNullAndEmptyArrays: true } },
        ];

        if (filters?.search && filters.search.trim().length > 0) {
            const escaped = filters.search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            const regex = new RegExp(escaped, "i");
            pipeline.push({
                $match: {
                    $or: [
                        { "userDoc.fullName": regex },
                        { "userDoc.providerProfile.identity.providerName": regex },
                    ],
                },
            });
        }

        pipeline.push(
            {
                $sort: {
                    selectedProjectCount: -1,
                    "userDoc.fullName": 1,
                    _id: 1,
                },
            },
            {
                $facet: {
                    items: [{ $skip: skip }, { $limit: safePageSize }],
                    totalCount: [{ $count: "count" }],
                },
            }
        );

        const [agg] = await ProposalModel.aggregate<{
            items: Array<{
                _id: Types.ObjectId;
                selectedProjectCount: number;
                projects: Array<{
                    issueId: Types.ObjectId;
                    status: IssueStatus;
                    fundingType: ProposalFundingType;
                    budgetPaise: number;
                    fundingSnapshot?: Record<string, unknown>;
                    completionStatus?: "PENDING" | "APPROVED" | "REJECTED";
                }>;
                userDoc?: {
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

        const rawProviders = agg?.items ?? [];
        const totalItems = agg?.totalCount?.[0]?.count ?? 0;
        const providerObjectIds = rawProviders.map((p) => p._id);

        const [walletDocs, txGroups] = await Promise.all([
            providerObjectIds.length > 0
                ? ProviderWalletModel.find({
                    providerUserId: { $in: providerObjectIds },
                }).lean()
                : Promise.resolve([]),
            providerObjectIds.length > 0
                ? ProviderWalletTransactionModel.aggregate<{
                    _id: {
                        providerUserId: Types.ObjectId;
                        issueId: Types.ObjectId;
                        type: "OPERATIONAL_SUPPORT" | "COMPLETION_RELEASE";
                        direction: "CREDIT" | "DEBIT";
                    };
                    totalPaise: number;
                }>([
                    {
                        $match: {
                            providerUserId: { $in: providerObjectIds },
                            status: "COMPLETED",
                        },
                    },
                    {
                        $group: {
                            _id: {
                                providerUserId: "$providerUserId",
                                issueId: "$issueId",
                                type: "$type",
                                direction: "$direction",
                            },
                            totalPaise: { $sum: "$amountPaise" },
                        },
                    },
                ])
                : Promise.resolve([]),
        ]);

        const walletByProvider = new Map(
            walletDocs.map((w) => [w.providerUserId.toString(), w])
        );

        const txMapByProvider = new Map<
            string,
            {
                totalCredits: number;
                totalDebits: number;
                opTotal: number;
                compTotal: number;
                byIssue: Map<string, { op: number; comp: number }>;
            }
        >();

        for (const row of txGroups) {
            const pid = row._id.providerUserId.toString();
            const iid = row._id.issueId.toString();
            const amt = toSafeIntPaise(row.totalPaise);

            let bucket = txMapByProvider.get(pid);
            if (!bucket) {
                bucket = {
                    totalCredits: 0,
                    totalDebits: 0,
                    opTotal: 0,
                    compTotal: 0,
                    byIssue: new Map(),
                };
                txMapByProvider.set(pid, bucket);
            }

            if (row._id.direction === "CREDIT") {
                bucket.totalCredits += amt;
                const issueEntry = bucket.byIssue.get(iid) ?? { op: 0, comp: 0 };
                if (row._id.type === "OPERATIONAL_SUPPORT") {
                    bucket.opTotal += amt;
                    issueEntry.op += amt;
                } else if (row._id.type === "COMPLETION_RELEASE") {
                    bucket.compTotal += amt;
                    issueEntry.comp += amt;
                }
                bucket.byIssue.set(iid, issueEntry);
            } else {
                bucket.totalDebits += amt;
            }
        }

        const items: AdminProviderFinanceOverviewItemDTO[] = rawProviders.map((prov) => {
            const pid = prov._id.toString();
            const wallet = walletByProvider.get(pid);
            const txStats = txMapByProvider.get(pid) ?? {
                totalCredits: 0,
                totalDebits: 0,
                opTotal: 0,
                compTotal: 0,
                byIssue: new Map<string, { op: number; comp: number }>(),
            };

            let communityProjectCount = 0;
            let ngoOwnFundedProjectCount = 0;
            let totalSelectedCommunityBudgetPaise = 0;
            let expectedRemainingReleasesPaise = 0;
            let hasMissingCreditAnomaly = false;

            for (const proj of prov.projects) {
                if (proj.fundingType !== ProposalFundingType.COMMUNITY_FUNDING) {
                    ngoOwnFundedProjectCount += 1;
                    continue;
                }
                communityProjectCount += 1;
                totalSelectedCommunityBudgetPaise += toSafeIntPaise(proj.budgetPaise);

                const issueTx = txStats.byIssue.get(proj.issueId.toString()) ?? { op: 0, comp: 0 };
                const calc = computeProjectReleaseState({
                    status: proj.status,
                    completionStatus: proj.completionStatus,
                    fundingSnapshot: proj.fundingSnapshot as never,
                    completedOperationalPaise: issueTx.op,
                    completedCompletionPaise: issueTx.comp,
                });

                expectedRemainingReleasesPaise += calc.remainingTotalPaise;
                if (calc.reconciliationWarnings.length > 0) {
                    hasMissingCreditAnomaly = true;
                }
            }

            const reconciliation = reconcileProviderWallet({
                storedBalancePaise: wallet?.balancePaise ?? 0,
                storedTotalCreditedPaise: wallet?.totalCreditedPaise ?? 0,
                completedCreditsPaise: txStats.totalCredits,
                completedDebitsPaise: txStats.totalDebits,
            });

            const providerName =
                prov.userDoc?.providerProfile?.identity?.providerName ||
                prov.userDoc?.fullName ||
                "Service Provider";

            return {
                providerUserId: pid,
                providerName,
                fullName: prov.userDoc?.fullName || providerName,
                providerType: prov.userDoc?.providerProfile?.identity?.providerType,
                selectedProjectCount: prov.selectedProjectCount,
                communityProjectCount,
                ngoOwnFundedProjectCount,
                totalSelectedCommunityBudgetPaise,
                operationalSupportCreditedPaise: txStats.opTotal,
                completionReleasesCreditedPaise: txStats.compTotal,
                totalWalletCreditsPaise: txStats.totalCredits,
                expectedRemainingReleasesPaise,
                currentWalletBalancePaise: wallet?.balancePaise ?? 0,
                expectedWalletBalancePaise: reconciliation.expectedBalancePaise,
                isWalletReconciled: reconciliation.isReconciled,
                hasMissingCreditAnomaly,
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
