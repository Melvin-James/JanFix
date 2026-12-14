import type { IssueStatus, ExecutionStatus } from "../../issues/types/issue";

export interface WalletReconciliationReport {
  storedBalancePaise: number;
  storedTotalCreditedPaise: number;
  completedCreditsPaise: number;
  completedDebitsPaise: number;
  expectedBalancePaise: number;
  discrepancyPaise: number;
  isReconciled: boolean;
  warnings: string[];
}

export interface ProviderRevenueOverview {
  providerUserId: string;
  wallet: {
    id: string;
    balancePaise: number;
    totalCreditedPaise: number;
  };
  reconciliation: WalletReconciliationReport;
  credited: {
    operationalSupportPaise: number;
    completionReleasePaise: number;
    totalCreditedPaise: number;
    completedTransactionsCount: number;
  };
  projects: {
    totalSelectedCount: number;
    communitySelectedCount: number;
    ngoOwnFundedCount: number;
    activeProjectsCount: number;
    completedProjectsCount: number;
    totalSelectedCommunityBudgetPaise: number;
    activeCommunityBudgetPaise: number;
    completedCommunityEarningsPaise: number;
  };
  expectedReleases: {
    expectedOperationalSupportPaise: number;
    expectedCompletionReleasePaise: number;
    remainingEligiblePaise: number;
    awaitingCompletionApprovalPaise: number;
    pendingExecutionCompletionPaise: number;
    notYetEligiblePaise: number;
    totalRemainingCommunityAllocationPaise: number;
    anomalyCount: number;
  };
  anomalyWarnings: string[];
  currency: string;
}

export type OperationalReleaseStage =
  | "CREDITED"
  | "ELIGIBLE"
  | "NOT_ELIGIBLE"
  | "ANOMALY_MISSING_CREDIT"
  | "NOT_APPLICABLE";

export type CompletionReleaseStage =
  | "CREDITED"
  | "AWAITING_ADMIN_APPROVAL"
  | "PENDING_COMPLETION"
  | "NOT_ELIGIBLE"
  | "ANOMALY_MISSING_CREDIT"
  | "NOT_APPLICABLE";

export interface ProviderProjectFinancialItem {
  issueId: string;
  proposalId: string;
  title: string;
  categoryName?: string;
  locationSummary?: string;
  status: IssueStatus;
  executionStatus?: ExecutionStatus;
  completionStatus?: "PENDING" | "APPROVED" | "REJECTED";
  fundingType: "COMMUNITY_FUNDING" | "NGO_OWN_FUNDING";
  selectedAt: string;
  selectedBudgetPaise: number;
  operationalSupportAllocatedPaise: number;
  completionReleaseAllocatedPaise: number;
  operationalSupportCreditedPaise: number;
  completionReleaseCreditedPaise: number;
  totalCreditedPaise: number;
  remainingExpectedPaise: number;
  remainingEligiblePaise: number;
  awaitingCompletionApprovalPaise: number;
  notYetEligiblePaise: number;
  operationalStage: OperationalReleaseStage;
  completionStage: CompletionReleaseStage;
  hasReconciliationAnomaly: boolean;
  reconciliationWarnings: string[];
}

export interface ProviderProjectFinancialDetail extends ProviderProjectFinancialItem {
  fundingSnapshot: {
    fundingType: "COMMUNITY_FUNDING" | "NGO_OWN_FUNDING";
    providerBudgetPaise: number;
    platformFeeRatePercent: number;
    platformFeePaise: number;
    fundingTargetPaise: number;
    amountRaisedPaise: number;
    operationalSupportPercent: number;
    finalReleasePercent: number;
    operationalSupportPaise: number;
    finalReleasePaise: number;
    operationalSupportReleasedAt?: string;
    finalReleaseCreditedAt?: string;
    selectedAt: string;
  };
  selectedProposal: {
    id: string;
    estimatedTeamSize: number;
    estimatedDurationHours: number;
    totalBudgetPaise: number;
    budgetItems: Array<{
      id?: string;
      heading: string;
      amountPaise: number;
    }>;
    submittedAt: string;
  };
  releaseTransactions: Array<{
    id: string;
    type: "OPERATIONAL_SUPPORT" | "COMPLETION_RELEASE";
    direction: "CREDIT";
    status: "COMPLETED";
    amountPaise: number;
    description: string;
    releasedById: string;
    releasedByName: string;
    createdAt: string;
  }>;
}
