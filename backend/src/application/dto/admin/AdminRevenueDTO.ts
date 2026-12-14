import type { IssueStatus } from "../../../domain/enums/IssueStatus.ts";
import type { ProposalFundingType } from "../../../domain/enums/ProposalFundingType.ts";
import type {
    FeeRecognitionStatus,
    ReversalStatus,
    RevenueRangePreset,
} from "../../../shared/utils/financialReporting.ts";

export interface MonthlyRevenueTrendPointDTO {
    monthKey: string; // YYYY-MM in Asia/Kolkata
    label: string;    // e.g. "Dec 2026"
    earnedFeePaise: number;
    potentialFeePaise: number;
    recordedFeeReversalPaise: number;
    netRecognizedFeePaise: number;
    earnedProjectsCount: number;
    potentialProjectsCount: number;
    fallbackDatesCount: number;
}

export interface AdminPlatformRevenueOverviewDTO {
    dateRange: {
        preset: RevenueRangePreset;
        startDate?: string | undefined;
        endDate?: string | undefined;
        timezone: "Asia/Kolkata";
    };
    platformFees: {
        earnedPlatformFeesPaise: number;
        potentialPlatformFeesPaise: number;
        recordedPlatformFeeReversalsPaise: number;
        netRecognizedPlatformFeesPaise: number;
        fundedCommunityProjectsCount: number;
        fundraisingCommunityProjectsCount: number;
        ngoOwnFundedProjectsCount: number;
        fallbackRecognitionDateCount: number;
        automaticStripeRefundWebhookSupported: boolean;
    };
    providerAllocations: {
        totalProviderBudgetAllocatedPaise: number;
        operationalSupportCreditedPaise: number;
        completionReleasesCreditedPaise: number;
        totalProviderWalletCreditsPaise: number;
        outstandingProviderAllocationsPaise: number;
        completedWalletTransactionsCount: number;
    };
    trends: MonthlyRevenueTrendPointDTO[];
    currency: string;
}

export interface AdminRevenueIssueItemDTO {
    issueId: string;
    title: string;
    categoryName?: string | undefined;
    locationSummary?: string | undefined;
    status: IssueStatus;
    fundingType: ProposalFundingType;
    selectedProvider?: {
        id: string;
        displayName: string;
        providerType?: string | undefined;
    } | undefined;
    providerBudgetPaise: number;
    platformFeeRatePercent: number;
    platformFeePaise: number;
    fundingTargetPaise: number;
    amountRaisedPaise: number;
    feeRecognitionStatus: FeeRecognitionStatus;
    recognitionDate?: string | undefined;
    usedFallbackDate: boolean;
    reversalStatus: ReversalStatus;
    recordedFeeReversalPaise: number;
}

export interface AdminRevenueIssueDetailDTO extends AdminRevenueIssueItemDTO {
    description: string;
    selectedProposalId: string;
    fundingSnapshot: {
        operationalSupportPercent: number;
        finalReleasePercent: number;
        operationalSupportPaise: number;
        finalReleasePaise: number;
        operationalSupportReleasedAt?: string | undefined;
        finalReleaseCreditedAt?: string | undefined;
        selectedAt: string;
    };
    contributions: {
        successfulDonationsCount: number;
        successfulDonationsTotalPaise: number;
        recordedContributionReversalsPaise: number;
        pendingOrFailedExcludedNote: string;
    };
    walletReleases: {
        operationalSupportCreditedPaise: number;
        completionReleaseCreditedPaise: number;
        totalCreditedPaise: number;
        remainingAllocationPaise: number;
        transactions: Array<{
            id: string;
            type: "OPERATIONAL_SUPPORT" | "COMPLETION_RELEASE";
            amountPaise: number;
            status: "COMPLETED";
            description: string;
            releasedById: string;
            releasedByName: string;
            createdAt: string;
        }>;
    };
    reconciliationWarnings: string[];
}

export interface AdminProviderFinanceOverviewItemDTO {
    providerUserId: string;
    providerName: string;
    fullName: string;
    providerType?: string | undefined;
    selectedProjectCount: number;
    communityProjectCount: number;
    ngoOwnFundedProjectCount: number;
    totalSelectedCommunityBudgetPaise: number;
    operationalSupportCreditedPaise: number;
    completionReleasesCreditedPaise: number;
    totalWalletCreditsPaise: number;
    expectedRemainingReleasesPaise: number;
    currentWalletBalancePaise: number;
    expectedWalletBalancePaise: number;
    isWalletReconciled: boolean;
    hasMissingCreditAnomaly: boolean;
}

export interface AdminProviderFinanceDetailDTO {
    provider: AdminProviderFinanceOverviewItemDTO;
    walletReconciliationWarnings: string[];
    projects: Array<{
        issueId: string;
        title: string;
        status: IssueStatus;
        fundingType: ProposalFundingType;
        providerBudgetPaise: number;
        operationalSupportCreditedPaise: number;
        completionReleaseCreditedPaise: number;
        remainingExpectedPaise: number;
        hasAnomaly: boolean;
    }>;
    recentTransactions: Array<{
        id: string;
        issueId: string;
        issueTitle: string;
        type: "OPERATIONAL_SUPPORT" | "COMPLETION_RELEASE";
        direction: "CREDIT";
        amountPaise: number;
        status: "COMPLETED";
        description: string;
        createdAt: string;
    }>;
}
