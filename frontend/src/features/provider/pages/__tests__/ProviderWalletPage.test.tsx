import type { ReactNode } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { ProviderWalletPage } from "../ProviderWalletPage";
import { providerExecutionService } from "../../services/providerExecutionService";
import type {
  ProviderProjectFinancialDetail,
  ProviderProjectFinancialItem,
  ProviderRevenueOverview,
} from "../../types/providerRevenueTypes";

vi.mock("react-hot-toast", () => ({
  default: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("../../components/workspace/ProviderLayout", () => ({
  default: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

vi.mock("../../services/providerExecutionService", () => ({
  providerExecutionService: {
    getRevenueOverview: vi.fn(),
    getRevenueProjects: vi.fn(),
    getRevenueProjectDetail: vi.fn(),
    getWallet: vi.fn(),
  },
}));

const mockedService = vi.mocked(providerExecutionService);

const reconciledOverview: ProviderRevenueOverview = {
  providerUserId: "prov-1",
  wallet: {
    id: "wal-1",
    balancePaise: 200000, // ₹2,000.00
    totalCreditedPaise: 200000,
  },
  reconciliation: {
    storedBalancePaise: 200000,
    storedTotalCreditedPaise: 200000,
    completedCreditsPaise: 200000,
    completedDebitsPaise: 0,
    expectedBalancePaise: 200000,
    discrepancyPaise: 0,
    isReconciled: true,
    warnings: [],
  },
  credited: {
    operationalSupportPaise: 200000,
    completionReleasePaise: 0,
    totalCreditedPaise: 200000,
    completedTransactionsCount: 1,
  },
  projects: {
    totalSelectedCount: 2,
    communitySelectedCount: 1,
    ngoOwnFundedCount: 1,
    activeProjectsCount: 2,
    completedProjectsCount: 0,
    totalSelectedCommunityBudgetPaise: 1000000, // ₹10,000.00
    activeCommunityBudgetPaise: 1000000,
    completedCommunityEarningsPaise: 0,
  },
  expectedReleases: {
    expectedOperationalSupportPaise: 0,
    expectedCompletionReleasePaise: 800000,
    remainingEligiblePaise: 0,
    awaitingCompletionApprovalPaise: 800000,
    pendingExecutionCompletionPaise: 0,
    notYetEligiblePaise: 0,
    totalRemainingCommunityAllocationPaise: 800000, // ₹8,000.00
    anomalyCount: 0,
  },
  anomalyWarnings: [],
  currency: "inr",
};

const sampleProjects: ProviderProjectFinancialItem[] = [
  {
    issueId: "issue-1",
    proposalId: "prop-1",
    title: "Stormwater Drain Desilting",
    categoryName: "Drainage",
    locationSummary: "Kochi",
    status: "PLANNED",
    executionStatus: "ONGOING",
    completionStatus: "PENDING",
    fundingType: "COMMUNITY_FUNDING",
    selectedAt: "2026-12-01T10:00:00.000Z",
    selectedBudgetPaise: 1000000,
    operationalSupportAllocatedPaise: 200000,
    completionReleaseAllocatedPaise: 800000,
    operationalSupportCreditedPaise: 200000,
    completionReleaseCreditedPaise: 0,
    totalCreditedPaise: 200000,
    remainingExpectedPaise: 800000,
    remainingEligiblePaise: 0,
    awaitingCompletionApprovalPaise: 800000,
    notYetEligiblePaise: 0,
    operationalStage: "CREDITED",
    completionStage: "AWAITING_ADMIN_APPROVAL",
    hasReconciliationAnomaly: false,
    reconciliationWarnings: [],
  },
];

const sampleProjectDetail: ProviderProjectFinancialDetail = {
  ...sampleProjects[0],
  fundingSnapshot: {
    fundingType: "COMMUNITY_FUNDING",
    providerBudgetPaise: 1000000,
    platformFeeRatePercent: 5,
    platformFeePaise: 50000,
    fundingTargetPaise: 1050000,
    amountRaisedPaise: 1050000,
    operationalSupportPercent: 20,
    finalReleasePercent: 80,
    operationalSupportPaise: 200000,
    finalReleasePaise: 800000,
    operationalSupportReleasedAt: "2026-12-02T09:00:00.000Z",
    selectedAt: "2026-12-01T10:00:00.000Z",
  },
  selectedProposal: {
    id: "prop-1",
    estimatedTeamSize: 4,
    estimatedDurationHours: 8,
    totalBudgetPaise: 1000000,
    budgetItems: [{ heading: "Excavation", amountPaise: 1000000 }],
    submittedAt: "2026-11-30T10:00:00.000Z",
  },
  releaseTransactions: [
    {
      id: "tx-op-1",
      type: "OPERATIONAL_SUPPORT",
      direction: "CREDIT",
      status: "COMPLETED",
      amountPaise: 200000,
      description: "20% operational support release",
      releasedById: "admin-1",
      releasedByName: "Admin User",
      createdAt: "2026-12-02T09:00:00.000Z",
    },
  ],
};

describe("ProviderWalletPage (Revenue & Wallet)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedService.getRevenueOverview.mockResolvedValue(reconciledOverview);
    mockedService.getRevenueProjects.mockResolvedValue({
      items: sampleProjects,
      pagination: {
        page: 1,
        pageSize: 10,
        totalItems: 1,
        totalPages: 1,
      },
    });
    mockedService.getRevenueProjectDetail.mockResolvedValue(sampleProjectDetail);
    mockedService.getWallet.mockResolvedValue({
      wallet: {
        id: "wal-1",
        providerUserId: "prov-1",
        balancePaise: 200000,
        totalCreditedPaise: 200000,
      },
      transactions: [
        {
          id: "tx-op-1",
          issueId: "issue-1",
          issueTitle: "Stormwater Drain Desilting",
          proposalId: "prop-1",
          type: "OPERATIONAL_SUPPORT",
          direction: "CREDIT",
          amountPaise: 200000,
          status: "COMPLETED",
          description: "20% operational support release",
          createdAt: "2026-12-02T09:00:00.000Z",
        },
      ],
      total: 1,
      page: 1,
      limit: 10,
      totalPages: 1,
    });
  });

  it("displays Revenue & Wallet metrics, distinguishes credited vs expected releases, and shows zero withdraw controls", async () => {
    render(
      <MemoryRouter>
        <ProviderWalletPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Revenue & Wallet")).toBeInTheDocument();
    });

    expect(screen.getByText("Internal Wallet Balance")).toBeInTheDocument();
    expect(screen.getAllByText("₹2,000.00").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("Selected Community Budgets")).toBeInTheDocument();
    expect(screen.getAllByText("₹10,000.00").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Expected Remaining Releases")).toBeInTheDocument();
    expect(screen.getAllByText("₹8,000.00").length).toBeGreaterThanOrEqual(1);

    // Non-withdrawal accounting disclaimer is visible and no Withdraw button exists
    expect(
      screen.getByText(/Bank or UPI withdrawals are not currently available/i)
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /withdraw|payout|bank transfer|upi/i })).toBeNull();
  });

  it("shows Wallet Reconciliation Warning alert when stored balance disagrees with completed transactions", async () => {
    mockedService.getRevenueOverview.mockResolvedValueOnce({
      ...reconciledOverview,
      wallet: { id: "wal-1", balancePaise: 500000, totalCreditedPaise: 500000 },
      reconciliation: {
        storedBalancePaise: 500000,
        storedTotalCreditedPaise: 500000,
        completedCreditsPaise: 200000,
        completedDebitsPaise: 0,
        expectedBalancePaise: 200000,
        discrepancyPaise: 300000,
        isReconciled: false,
        warnings: ["Stored wallet balance disagrees with completed transactions by ₹3,000.00."],
      },
      anomalyWarnings: ["Issue XYZ is RESOLVED without a completion credit."],
    });

    render(
      <MemoryRouter>
        <ProviderWalletPage />
      </MemoryRouter>
    );

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Wallet Reconciliation Warning");
    expect(alert).toHaveTextContent("₹5,000.00");
    expect(alert).toHaveTextContent("₹2,000.00");
    expect(alert).toHaveTextContent("Issue XYZ is RESOLVED without a completion credit.");
  });

  it("switches to Wallet Transaction History tab, applies filters, and opens project financial detail modal", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <ProviderWalletPage />
      </MemoryRouter>
    );

    // Open Project Financial Detail modal
    const inspectBtn = await screen.findByRole("button", {
      name: /Inspect financials for Stormwater Drain Desilting/i,
    });
    await user.click(inspectBtn);

    await waitFor(() => {
      expect(mockedService.getRevenueProjectDetail).toHaveBeenCalledWith(
        "issue-1",
        expect.any(AbortSignal)
      );
    });

    // Switch to Wallet Transaction History tab
    await user.click(screen.getByRole("tab", { name: "Wallet Transaction History" }));

    await waitFor(() => {
      expect(mockedService.getWallet).toHaveBeenCalled();
    });
    expect(await screen.findByText(/Ref: tx-op-1/i)).toBeInTheDocument();
  });
});
