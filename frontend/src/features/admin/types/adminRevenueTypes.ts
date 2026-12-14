import type { IssueStatus } from "../../issues/types/issue";

export type RevenueRangePreset =
  | "THIS_MONTH"
  | "LAST_MONTH"
  | "LAST_3_MONTHS"
  | "THIS_YEAR"
  | "ALL_TIME"
  | "CUSTOM";

export type FeeRecognitionStatus = "EARNED" | "POTENTIAL" | "NOT_APPLICABLE";
export type ReversalStatus = "NONE" | "REVERSED";

export interface MonthlyRevenueTrendPoint {
  monthKey: string;
  label: string;
  earnedFeePaise: number;
  potentialFeePaise: number;
  recordedFeeReversalPaise: number;
  netRecognizedFeePaise: number;
  earnedProjectsCount: number;
  potentialProjectsCount: number;
  fallbackDatesCount: number;
}

export interface AdminPlatformRevenueOverview {
  dateRange: {
    preset: RevenueRangePreset;
    startDate?: string;
    endDate?: string;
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
  trends: MonthlyRevenueTrendPoint[];
  currency: string;
}

export interface AdminRevenueIssueItem {
  issueId: string;
  title: string;
  categoryName?: string;
  locationSummary?: string;
  status: IssueStatus;
  fundingType: "COMMUNITY_FUNDING" | "NGO_OWN_FUNDING";
  selectedProvider?: {
    id: string;
    displayName: string;
    providerType?: string;
  };
  providerBudgetPaise: number;
  platformFeeRatePercent: number;
  platformFeePaise: number;
  fundingTargetPaise: number;
  amountRaisedPaise: number;
  feeRecognitionStatus: FeeRecognitionStatus;
  recognitionDate?: string;
  usedFallbackDate: boolean;
  reversalStatus: ReversalStatus;
  recordedFeeReversalPaise: number;
}

export interface AdminRevenueIssueDetail extends AdminRevenueIssueItem {
  description: string;
  selectedProposalId: string;
  fundingSnapshot: {
    operationalSupportPercent: number;
    finalReleasePercent: number;
    operationalSupportPaise: number;
    finalReleasePaise: number;
    operationalSupportReleasedAt?: string;
    finalReleaseCreditedAt?: string;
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

export interface AdminProviderFinanceOverviewItem {
  providerUserId: string;
  providerName: string;
  fullName: string;
  providerType?: string;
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

export interface AdminProviderFinanceDetail {
  provider: AdminProviderFinanceOverviewItem;
  walletReconciliationWarnings: string[];
  projects: Array<{
    issueId: string;
    title: string;
    status: IssueStatus;
    fundingType: "COMMUNITY_FUNDING" | "NGO_OWN_FUNDING";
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
