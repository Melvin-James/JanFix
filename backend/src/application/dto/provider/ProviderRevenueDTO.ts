import type { IssueStatus } from "../../../domain/enums/IssueStatus.ts";
import type { ProposalFundingType } from "../../../domain/enums/ProposalFundingType.ts";
import type { ExecutionStatus } from "../../../domain/enums/ExecutionStatus.ts";
import type {
    CompletionReleaseStage,
    OperationalReleaseStage,
    WalletReconciliationReport,
} from "../../../shared/utils/financialReporting.ts";

export interface ProviderRevenueOverviewDTO {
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

export interface ProviderProjectFinancialItemDTO {
    issueId: string;
    proposalId: string;
    title: string;
    categoryName?: string | undefined;
    locationSummary?: string | undefined;
    status: IssueStatus;
    executionStatus?: ExecutionStatus | undefined;
    completionStatus?: "PENDING" | "APPROVED" | "REJECTED" | undefined;
    fundingType: ProposalFundingType;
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

export interface ProviderProjectFinancialDetailDTO extends ProviderProjectFinancialItemDTO {
    fundingSnapshot: {
        fundingType: ProposalFundingType;
        providerBudgetPaise: number;
        platformFeeRatePercent: number;
        platformFeePaise: number;
        fundingTargetPaise: number;
        amountRaisedPaise: number;
        operationalSupportPercent: number;
        finalReleasePercent: number;
        operationalSupportPaise: number;
        finalReleasePaise: number;
        operationalSupportReleasedAt?: string | undefined;
        finalReleaseCreditedAt?: string | undefined;
        selectedAt: string;
    };
    selectedProposal: {
        id: string;
        estimatedTeamSize: number;
        estimatedDurationHours: number;
        totalBudgetPaise: number;
        budgetItems: Array<{
            id?: string | undefined;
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
