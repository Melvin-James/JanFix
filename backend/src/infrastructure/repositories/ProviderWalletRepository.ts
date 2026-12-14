import { Types, type ClientSession, type PipelineStage } from "mongoose";
import type {
    AdminReleaseHistoryFilters,
    CreditWalletInput,
    IProviderWalletRepository,
    ProviderWalletTotalsSummary,
    ProviderWalletTransactionFilters,
} from "../../domain/interface/IProviderWalletRepository.ts";
import type {
    AdminReleaseHistoryItem,
    AdminReleaseTotals,
    ProviderWallet,
    ProviderWalletTransaction,
    WalletTransactionDirection,
    WalletTransactionStatus,
    WalletTransactionType,
} from "../../domain/entities/ProviderWallet.ts";
import type { PaginatedResult } from "../../shared/types/Pagination.ts";
import { ProviderWalletModel } from "../models/ProviderWalletModel.ts";
import { ProviderWalletTransactionModel } from "../models/ProviderWalletTransactionModel.ts";
import { IssueModel } from "../models/IssueModel.ts";

export class ProviderWalletRepository implements IProviderWalletRepository {
    async getOrCreateWallet(
        providerUserId: string,
        session?: ClientSession
    ): Promise<ProviderWallet> {
        const doc = await ProviderWalletModel.findOneAndUpdate(
            { providerUserId: new Types.ObjectId(providerUserId) },
            {
                $setOnInsert: {
                    providerUserId: new Types.ObjectId(providerUserId),
                    balancePaise: 0,
                    totalCreditedPaise: 0,
                },
            },
            {
                upsert: true,
                returnDocument: "after",
                ...(session ? { session } : {}),
            }
        );

        return {
            id: doc._id.toString(),
            providerUserId: doc.providerUserId.toString(),
            balancePaise: doc.balancePaise,
            totalCreditedPaise: doc.totalCreditedPaise,
            createdAt: doc.createdAt,
            updatedAt: doc.updatedAt,
        };
    }

    async creditWalletAtomic(
        input: CreditWalletInput,
        session: ClientSession
    ): Promise<{ wallet: ProviderWallet; transaction: ProviderWalletTransaction }> {
        const txDoc = new ProviderWalletTransactionModel({
            providerUserId: new Types.ObjectId(input.providerUserId),
            issueId: new Types.ObjectId(input.issueId),
            proposalId: new Types.ObjectId(input.proposalId),
            type: input.type,
            direction: "CREDIT",
            amountPaise: input.amountPaise,
            status: "COMPLETED",
            description: input.description,
            releasedBy: new Types.ObjectId(input.releasedBy),
        });

        const savedTx = await txDoc.save({ session });

        const walletDoc = await ProviderWalletModel.findOneAndUpdate(
            { providerUserId: new Types.ObjectId(input.providerUserId) },
            {
                $inc: {
                    balancePaise: input.amountPaise,
                    totalCreditedPaise: input.amountPaise,
                },
            },
            {
                upsert: true,
                returnDocument: "after",
                session,
            }
        );

        return {
            wallet: {
                id: walletDoc._id.toString(),
                providerUserId: walletDoc.providerUserId.toString(),
                balancePaise: walletDoc.balancePaise,
                totalCreditedPaise: walletDoc.totalCreditedPaise,
                createdAt: walletDoc.createdAt,
                updatedAt: walletDoc.updatedAt,
            },
            transaction: {
                id: savedTx._id.toString(),
                providerUserId: savedTx.providerUserId.toString(),
                issueId: savedTx.issueId.toString(),
                proposalId: savedTx.proposalId.toString(),
                type: savedTx.type,
                direction: savedTx.direction,
                amountPaise: savedTx.amountPaise,
                status: savedTx.status,
                description: savedTx.description,
                releasedBy: savedTx.releasedBy.toString(),
                createdAt: savedTx.createdAt,
                updatedAt: savedTx.updatedAt,
            },
        };
    }

    async getTransactionsByProvider(
        providerUserId: string,
        page: number,
        limit: number,
        filters?: ProviderWalletTransactionFilters
    ): Promise<{ transactions: ProviderWalletTransaction[]; total: number }> {
        const skip = Math.max(0, (page - 1) * limit);
        const query: Record<string, unknown> = {
            providerUserId: new Types.ObjectId(providerUserId),
        };

        if (filters?.type && filters.type !== "ALL") {
            query.type = filters.type;
        }
        if (filters?.status && filters.status !== "ALL") {
            query.status = filters.status;
        }
        if (filters?.startDate || filters?.endDate) {
            const range: Record<string, Date> = {};
            if (filters.startDate) range.$gte = filters.startDate;
            if (filters.endDate) range.$lte = filters.endDate;
            query.createdAt = range;
        }
        if (filters?.search && filters.search.trim().length > 0) {
            const escaped = filters.search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            const regex = new RegExp(escaped, "i");
            const matchingIssues = await IssueModel.find({ title: regex })
                .select("_id")
                .lean();
            const issueObjectIds = matchingIssues.map((i) => i._id);
            query.$or = [
                { description: regex },
                ...(issueObjectIds.length > 0 ? [{ issueId: { $in: issueObjectIds } }] : []),
                ...(Types.ObjectId.isValid(filters.search.trim())
                    ? [{ _id: new Types.ObjectId(filters.search.trim()) }]
                    : []),
            ];
        }

        const [docs, total] = await Promise.all([
            ProviderWalletTransactionModel.find(query)
                .sort({ createdAt: -1, _id: -1 })
                .skip(skip)
                .limit(limit)
                .populate("issueId", "title"),
            ProviderWalletTransactionModel.countDocuments(query),
        ]);

        const transactions: ProviderWalletTransaction[] = docs.map((doc) => {
            const issuePop = doc.issueId as unknown as { _id?: Types.ObjectId; title?: string } | Types.ObjectId;
            const issueIdStr =
                issuePop && typeof issuePop === "object" && "_id" in issuePop && issuePop._id
                    ? issuePop._id.toString()
                    : doc.issueId.toString();
            const issueTitle =
                issuePop && typeof issuePop === "object" && "title" in issuePop
                    ? issuePop.title
                    : undefined;

            return {
                id: doc._id.toString(),
                providerUserId: doc.providerUserId.toString(),
                issueId: issueIdStr,
                issueTitle,
                proposalId: doc.proposalId.toString(),
                type: doc.type,
                direction: doc.direction,
                amountPaise: doc.amountPaise,
                status: doc.status,
                description: doc.description,
                releasedBy: doc.releasedBy.toString(),
                createdAt: doc.createdAt,
                updatedAt: doc.updatedAt,
            };
        });

        return { transactions, total };
    }

    async getProviderWalletTotalsSummary(
        providerUserId: string
    ): Promise<ProviderWalletTotalsSummary> {
        if (!Types.ObjectId.isValid(providerUserId)) {
            return {
                completedCreditsPaise: 0,
                completedDebitsPaise: 0,
                operationalSupportCreditedPaise: 0,
                completionReleaseCreditedPaise: 0,
                completedTransactionsCount: 0,
            };
        }

        const grouped = await ProviderWalletTransactionModel.aggregate<{
            _id: { type: WalletTransactionType; direction: WalletTransactionDirection };
            totalPaise: number;
            count: number;
        }>([
            {
                $match: {
                    providerUserId: new Types.ObjectId(providerUserId),
                    status: "COMPLETED",
                },
            },
            {
                $group: {
                    _id: { type: "$type", direction: "$direction" },
                    totalPaise: { $sum: "$amountPaise" },
                    count: { $sum: 1 },
                },
            },
        ]);

        let completedCreditsPaise = 0;
        let completedDebitsPaise = 0;
        let operationalSupportCreditedPaise = 0;
        let completionReleaseCreditedPaise = 0;
        let completedTransactionsCount = 0;

        for (const row of grouped) {
            const amt = Math.trunc(row.totalPaise || 0);
            completedTransactionsCount += row.count || 0;
            if (row._id.direction === "CREDIT") {
                completedCreditsPaise += amt;
                if (row._id.type === "OPERATIONAL_SUPPORT") {
                    operationalSupportCreditedPaise += amt;
                } else if (row._id.type === "COMPLETION_RELEASE") {
                    completionReleaseCreditedPaise += amt;
                }
            } else {
                completedDebitsPaise += amt;
            }
        }

        return {
            completedCreditsPaise,
            completedDebitsPaise,
            operationalSupportCreditedPaise,
            completionReleaseCreditedPaise,
            completedTransactionsCount,
        };
    }

    async hasTransactionForIssue(
        issueId: string,
        type: WalletTransactionType
    ): Promise<boolean> {
        const count = await ProviderWalletTransactionModel.countDocuments({
            issueId: new Types.ObjectId(issueId),
            type,
        });
        return count > 0;
    }

    async findAdminReleaseHistory(
        page: number,
        pageSize: number,
        filters?: AdminReleaseHistoryFilters
    ): Promise<PaginatedResult<AdminReleaseHistoryItem>> {
        const safePage = Number.isInteger(page) && page > 0 ? page : 1;
        const safePageSize = Number.isInteger(pageSize) && pageSize > 0 ? Math.min(pageSize, 50) : 10;
        const skip = (safePage - 1) * safePageSize;

        const baseMatch: Record<string, unknown> = {};
        if (filters?.type && filters.type !== "ALL") {
            baseMatch.type = filters.type;
        }
        if (filters?.status && filters.status !== "ALL") {
            baseMatch.status = filters.status;
        } else {
            baseMatch.status = "COMPLETED";
        }
        if (filters?.startDate || filters?.endDate) {
            const createdAtRange: Record<string, Date> = {};
            if (filters.startDate) createdAtRange.$gte = filters.startDate;
            if (filters.endDate) createdAtRange.$lte = filters.endDate;
            baseMatch.createdAt = createdAtRange;
        }

        const pipeline: PipelineStage[] = [
            { $match: baseMatch },
            {
                $lookup: {
                    from: "users",
                    localField: "providerUserId",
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
            { $unwind: { path: "$providerDoc", preserveNullAndEmptyArrays: true } },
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
                                as: "categoryDoc",
                                pipeline: [{ $project: { name: 1 } }],
                            },
                        },
                        { $unwind: { path: "$categoryDoc", preserveNullAndEmptyArrays: true } },
                        {
                            $project: {
                                title: 1,
                                status: 1,
                                "location.city": 1,
                                "location.address": 1,
                                categoryName: "$categoryDoc.name",
                            },
                        },
                    ],
                },
            },
            { $unwind: { path: "$issueDoc", preserveNullAndEmptyArrays: true } },
            {
                $lookup: {
                    from: "users",
                    localField: "releasedBy",
                    foreignField: "_id",
                    as: "adminDoc",
                    pipeline: [{ $project: { fullName: 1 } }],
                },
            },
            { $unwind: { path: "$adminDoc", preserveNullAndEmptyArrays: true } },
        ];

        if (filters?.search && filters.search.trim().length > 0) {
            const escaped = filters.search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            const regex = new RegExp(escaped, "i");
            pipeline.push({
                $match: {
                    $or: [
                        { "issueDoc.title": regex },
                        { "providerDoc.fullName": regex },
                        { "providerDoc.providerProfile.identity.providerName": regex },
                        { description: regex },
                    ],
                },
            });
        }

        pipeline.push(
            { $sort: { createdAt: -1, _id: -1 } },
            {
                $facet: {
                    items: [{ $skip: skip }, { $limit: safePageSize }],
                    totalCount: [{ $count: "count" }],
                },
            }
        );

        const [aggResult] = await ProviderWalletTransactionModel.aggregate<{
            items: Array<{
                _id: Types.ObjectId;
                type: WalletTransactionType;
                direction: WalletTransactionDirection;
                status: WalletTransactionStatus;
                amountPaise: number;
                description: string;
                createdAt: Date;
                proposalId: Types.ObjectId;
                providerUserId: Types.ObjectId;
                issueId: Types.ObjectId;
                releasedBy: Types.ObjectId;
                providerDoc?: {
                    fullName?: string;
                    providerProfile?: {
                        identity?: {
                            providerName?: string;
                            providerType?: string;
                        };
                    };
                };
                issueDoc?: {
                    title?: string;
                    status?: string;
                    categoryName?: string;
                    location?: {
                        city?: string;
                        address?: string;
                    };
                };
                adminDoc?: {
                    fullName?: string;
                };
            }>;
            totalCount: Array<{ count: number }>;
        }>(pipeline);

        const totalItems = aggResult?.totalCount?.[0]?.count ?? 0;
        const rawItems = aggResult?.items ?? [];

        const items: AdminReleaseHistoryItem[] = rawItems.map((doc) => {
            const providerOrgName = doc.providerDoc?.providerProfile?.identity?.providerName;
            const providerDisplayName =
                providerOrgName || doc.providerDoc?.fullName || "Service Provider";

            return {
                id: doc._id.toString(),
                type: doc.type,
                direction: doc.direction,
                status: doc.status,
                amountPaise: doc.amountPaise,
                description: doc.description,
                createdAt: doc.createdAt,
                proposalId: doc.proposalId.toString(),
                provider: {
                    id: doc.providerUserId.toString(),
                    displayName: providerDisplayName,
                    providerType: doc.providerDoc?.providerProfile?.identity?.providerType,
                },
                issue: {
                    id: doc.issueId.toString(),
                    title: doc.issueDoc?.title || "Civic Project",
                    status: doc.issueDoc?.status || "PLANNED",
                    categoryName: doc.issueDoc?.categoryName,
                    locationSummary: doc.issueDoc?.location?.city || doc.issueDoc?.location?.address,
                },
                releasedBy: {
                    id: doc.releasedBy.toString(),
                    fullName: doc.adminDoc?.fullName || "JanFix Admin",
                },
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

    async getAdminReleaseTotals(): Promise<AdminReleaseTotals> {
        const grouped = await ProviderWalletTransactionModel.aggregate<{
            _id: WalletTransactionType;
            totalPaise: number;
            count: number;
        }>([
            { $match: { status: "COMPLETED" } },
            {
                $group: {
                    _id: "$type",
                    totalPaise: { $sum: "$amountPaise" },
                    count: { $sum: 1 },
                },
            },
        ]);

        const op = grouped.find((g) => g._id === "OPERATIONAL_SUPPORT");
        const comp = grouped.find((g) => g._id === "COMPLETION_RELEASE");
        const operationalSupportReleasedPaise = op?.totalPaise ?? 0;
        const completionReleasePaise = comp?.totalPaise ?? 0;
        const totalTransactionsCount = (op?.count ?? 0) + (comp?.count ?? 0);

        return {
            totalReleasedPaise: operationalSupportReleasedPaise + completionReleasePaise,
            totalTransactionsCount,
            operationalSupportReleasedPaise,
            completionReleasePaise,
        };
    }
}
