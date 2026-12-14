import { IssueStatus } from "../../../domain/enums/IssueStatus.ts";
import { ProposalFundingType } from "../../../domain/enums/ProposalFundingType.ts";
import type { IProviderWalletRepository } from "../../../domain/interface/IProviderWalletRepository.ts";
import { IssueModel } from "../../../infrastructure/models/IssueModel.ts";
import { ProviderWalletTransactionModel } from "../../../infrastructure/models/ProviderWalletTransactionModel.ts";
import {
    classifyIssueFeeRecognition,
    formatKolkataMonthLabel,
    resolveIssueRecognitionDate,
    resolveKolkataDateRange,
    toKolkataMonthKey,
    toSafeIntPaise,
} from "../../../shared/utils/financialReporting.ts";
import type {
    AdminPlatformRevenueOverviewDTO,
    MonthlyRevenueTrendPointDTO,
} from "../../dto/admin/AdminRevenueDTO.ts";

export interface AdminPlatformRevenueOverviewFilters {
    rangePreset?: string | undefined;
    startDate?: string | undefined;
    endDate?: string | undefined;
    fundingType?: string | undefined;
    now?: Date | undefined;
}

export class GetAdminPlatformRevenueOverviewUseCase {
    constructor(private readonly _walletRepository: IProviderWalletRepository) {}

    async execute(
        filters?: AdminPlatformRevenueOverviewFilters
    ): Promise<AdminPlatformRevenueOverviewDTO> {
        const range = resolveKolkataDateRange(
            {
                rangePreset: filters?.rangePreset,
                startDate: filters?.startDate,
                endDate: filters?.endDate,
            },
            filters?.now ?? new Date()
        );

        const rawFundingType = filters?.fundingType?.toUpperCase();
        const fundingTypeFilter: ProposalFundingType | "ALL" =
            rawFundingType === ProposalFundingType.COMMUNITY_FUNDING ||
            rawFundingType === ProposalFundingType.NGO_OWN_FUNDING
                ? rawFundingType
                : "ALL";

        const issueMatch: Record<string, unknown> = {
            selectedProposalId: { $exists: true, $ne: null },
        };
        if (fundingTypeFilter !== "ALL") {
            issueMatch["fundingSnapshot.fundingType"] = fundingTypeFilter;
        }

        const isAllTime = !range.startDate && !range.endDate;

        const [issueRows, releaseTotals] = await Promise.all([
            IssueModel.find(issueMatch)
                .select(
                    "status goalReachedAt createdAt fundingSnapshot.fundingType fundingSnapshot.providerBudgetPaise fundingSnapshot.platformFeePaise fundingSnapshot.selectedAt"
                )
                .lean(),
            isAllTime
                ? this._walletRepository.getAdminReleaseTotals()
                : this._getReleaseTotalsInRange(range.startDate, range.endDate),
        ]);

        let earnedPlatformFeesPaise = 0;
        let potentialPlatformFeesPaise = 0;
        const recordedPlatformFeeReversalsPaise = 0;
        let fundedCommunityProjectsCount = 0;
        let fundraisingCommunityProjectsCount = 0;
        let ngoOwnFundedProjectsCount = 0;
        let fallbackRecognitionDateCount = 0;
        let totalProviderBudgetAllocatedPaise = 0;

        const trendMap = new Map<string, MonthlyRevenueTrendPointDTO>();
        const getOrCreatePoint = (monthKey: string): MonthlyRevenueTrendPointDTO => {
            const existing = trendMap.get(monthKey);
            if (existing) return existing;
            const created: MonthlyRevenueTrendPointDTO = {
                monthKey,
                label: formatKolkataMonthLabel(monthKey),
                earnedFeePaise: 0,
                potentialFeePaise: 0,
                recordedFeeReversalPaise: 0,
                netRecognizedFeePaise: 0,
                earnedProjectsCount: 0,
                potentialProjectsCount: 0,
                fallbackDatesCount: 0,
            };
            trendMap.set(monthKey, created);
            return created;
        };

        const inRange = (d: Date | null): boolean => {
            if (!range.startDate && !range.endDate) return true;
            if (!d) return false;
            const ms = d.getTime();
            if (range.startDate && ms < range.startDate.getTime()) return false;
            if (range.endDate && ms > range.endDate.getTime()) return false;
            return true;
        };

        for (const doc of issueRows) {
            const fType = doc.fundingSnapshot?.fundingType;
            if (fType === ProposalFundingType.NGO_OWN_FUNDING) {
                const { date } = resolveIssueRecognitionDate({
                    recognitionStatus: "NOT_APPLICABLE",
                    selectedAt: doc.fundingSnapshot?.selectedAt,
                    createdAt: doc.createdAt,
                });
                if (inRange(date)) {
                    ngoOwnFundedProjectsCount += 1;
                }
                continue;
            }

            if (fType !== ProposalFundingType.COMMUNITY_FUNDING) continue;

            const recStatus = classifyIssueFeeRecognition(doc.status as IssueStatus, fType);
            const { date: recDate, usedFallback } = resolveIssueRecognitionDate({
                recognitionStatus: recStatus,
                goalReachedAt: doc.goalReachedAt,
                selectedAt: doc.fundingSnapshot?.selectedAt,
                createdAt: doc.createdAt,
            });

            if (!inRange(recDate)) continue;

            const feePaise = toSafeIntPaise(doc.fundingSnapshot?.platformFeePaise);
            const budgetPaise = toSafeIntPaise(doc.fundingSnapshot?.providerBudgetPaise);
            const monthKey = recDate ? toKolkataMonthKey(recDate) : "unknown";

            if (recStatus === "EARNED") {
                earnedPlatformFeesPaise += feePaise;
                fundedCommunityProjectsCount += 1;
                totalProviderBudgetAllocatedPaise += budgetPaise;
                if (usedFallback) {
                    fallbackRecognitionDateCount += 1;
                }
                if (recDate) {
                    const pt = getOrCreatePoint(monthKey);
                    pt.earnedFeePaise += feePaise;
                    pt.netRecognizedFeePaise += feePaise;
                    pt.earnedProjectsCount += 1;
                    if (usedFallback) pt.fallbackDatesCount += 1;
                }
            } else if (recStatus === "POTENTIAL") {
                potentialPlatformFeesPaise += feePaise;
                fundraisingCommunityProjectsCount += 1;
                if (recDate) {
                    const pt = getOrCreatePoint(monthKey);
                    pt.potentialFeePaise += feePaise;
                    pt.potentialProjectsCount += 1;
                }
            }
        }

        const trends = Array.from(trendMap.values()).sort((a, b) =>
            a.monthKey.localeCompare(b.monthKey)
        );

        const totalProviderWalletCreditsPaise = toSafeIntPaise(releaseTotals.totalReleasedPaise);
        const outstandingProviderAllocationsPaise = Math.max(
            0,
            totalProviderBudgetAllocatedPaise - totalProviderWalletCreditsPaise
        );

        return {
            dateRange: {
                preset: range.preset,
                startDate: range.startDateKey,
                endDate: range.endDateKey,
                timezone: "Asia/Kolkata",
            },
            platformFees: {
                earnedPlatformFeesPaise,
                potentialPlatformFeesPaise,
                recordedPlatformFeeReversalsPaise,
                netRecognizedPlatformFeesPaise:
                    earnedPlatformFeesPaise - recordedPlatformFeeReversalsPaise,
                fundedCommunityProjectsCount,
                fundraisingCommunityProjectsCount,
                ngoOwnFundedProjectsCount,
                fallbackRecognitionDateCount,
                automaticStripeRefundWebhookSupported: false,
            },
            providerAllocations: {
                totalProviderBudgetAllocatedPaise,
                operationalSupportCreditedPaise: toSafeIntPaise(
                    releaseTotals.operationalSupportReleasedPaise
                ),
                completionReleasesCreditedPaise: toSafeIntPaise(
                    releaseTotals.completionReleasePaise
                ),
                totalProviderWalletCreditsPaise,
                outstandingProviderAllocationsPaise,
                completedWalletTransactionsCount: releaseTotals.totalTransactionsCount,
            },
            trends,
            currency: "inr",
        };
    }

    private async _getReleaseTotalsInRange(startDate?: Date, endDate?: Date) {
        const match: Record<string, unknown> = { status: "COMPLETED" };
        if (startDate || endDate) {
            const range: Record<string, Date> = {};
            if (startDate) range.$gte = startDate;
            if (endDate) range.$lte = endDate;
            match.createdAt = range;
        }

        const grouped = await ProviderWalletTransactionModel.aggregate<{
            _id: "OPERATIONAL_SUPPORT" | "COMPLETION_RELEASE";
            totalPaise: number;
            count: number;
        }>([
            { $match: match },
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
        const operationalSupportReleasedPaise = toSafeIntPaise(op?.totalPaise);
        const completionReleasePaise = toSafeIntPaise(comp?.totalPaise);

        return {
            totalReleasedPaise: operationalSupportReleasedPaise + completionReleasePaise,
            totalTransactionsCount: (op?.count ?? 0) + (comp?.count ?? 0),
            operationalSupportReleasedPaise,
            completionReleasePaise,
        };
    }
}
