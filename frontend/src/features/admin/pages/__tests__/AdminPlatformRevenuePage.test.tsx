import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { AdminPlatformRevenuePage } from "../AdminPlatformRevenuePage";
import { adminRevenueService } from "../../services/adminRevenueService";
import type {
  AdminPlatformRevenueOverview,
  AdminProviderFinanceDetail,
  AdminProviderFinanceOverviewItem,
  AdminRevenueIssueDetail,
  AdminRevenueIssueItem,
} from "../../types/adminRevenueTypes";

vi.mock("react-hot-toast", () => ({
  default: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("../../services/adminRevenueService", () => ({
  adminRevenueService: {
    getOverview: vi.fn(),
    getIssues: vi.fn(),
    getIssueDetail: vi.fn(),
    getProviders: vi.fn(),
    getProviderDetail: vi.fn(),
  },
}));

const mockedService = vi.mocked(adminRevenueService);

const sampleOverview: AdminPlatformRevenueOverview = {
  dateRange: {
    preset: "ALL_TIME",
    timezone: "Asia/Kolkata",
  },
  platformFees: {
    earnedPlatformFeesPaise: 50000, // ₹500
    potentialPlatformFeesPaise: 20000, // ₹200
    recordedPlatformFeeReversalsPaise: 0,
    netRecognizedPlatformFeesPaise: 50000, // ₹500
    fundedCommunityProjectsCount: 1,
    fundraisingCommunityProjectsCount: 1,
    ngoOwnFundedProjectsCount: 1,
    fallbackRecognitionDateCount: 2,
    automaticStripeRefundWebhookSupported: false,
  },
  providerAllocations: {
    totalProviderBudgetAllocatedPaise: 1400000, // ₹14,000
    operationalSupportCreditedPaise: 200000, // ₹2,000
    completionReleasesCreditedPaise: 800000, // ₹8,000
    totalProviderWalletCreditsPaise: 1000000, // ₹10,000
    outstandingProviderAllocationsPaise: 400000, // ₹4,000
    completedWalletTransactionsCount: 2,
  },
  trends: [
    {
      monthKey: "2026-12",
      label: "Dec 2026",
      earnedFeePaise: 50000,
      potentialFeePaise: 20000,
      recordedFeeReversalPaise: 0,
      netRecognizedFeePaise: 50000,
      earnedProjectsCount: 1,
      potentialProjectsCount: 1,
      fallbackDatesCount: 2,
    },
  ],
  currency: "inr",
};

const sampleIssues: AdminRevenueIssueItem[] = [
  {
    issueId: "issue-earned-1",
    title: "Central Park Illumination",
    status: "RESOLVED",
    fundingType: "COMMUNITY_FUNDING",
    selectedProvider: { id: "prov-1", displayName: "AlphaCivic", providerType: "NGO" },
    providerBudgetPaise: 1000000,
    platformFeeRatePercent: 5,
    platformFeePaise: 50000,
    fundingTargetPaise: 1050000,
    amountRaisedPaise: 1050000,
    feeRecognitionStatus: "EARNED",
    recognitionDate: "2026-12-01T10:00:00.000Z",
    usedFallbackDate: false,
    reversalStatus: "NONE",
    recordedFeeReversalPaise: 0,
  },
  {
    issueId: "issue-ngo-1",
    title: "NGO Direct School Ramp",
    status: "PLANNED",
    fundingType: "NGO_OWN_FUNDING",
    selectedProvider: { id: "prov-1", displayName: "AlphaCivic", providerType: "NGO" },
    providerBudgetPaise: 0,
    platformFeeRatePercent: 0,
    platformFeePaise: 0,
    fundingTargetPaise: 0,
    amountRaisedPaise: 0,
    feeRecognitionStatus: "NOT_APPLICABLE",
    usedFallbackDate: false,
    reversalStatus: "NONE",
    recordedFeeReversalPaise: 0,
  },
];

const sampleIssueDetail: AdminRevenueIssueDetail = {
  ...sampleIssues[0],
  description: "LED lamp installation",
  selectedProposalId: "prop-1",
  fundingSnapshot: {
    operationalSupportPercent: 20,
    finalReleasePercent: 80,
    operationalSupportPaise: 200000,
    finalReleasePaise: 800000,
    operationalSupportReleasedAt: "2026-12-02T09:00:00.000Z",
    finalReleaseCreditedAt: "2026-12-05T17:30:00.000Z",
    selectedAt: "2026-12-01T08:00:00.000Z",
  },
  contributions: {
    successfulDonationsCount: 2,
    successfulDonationsTotalPaise: 1050000,
    recordedContributionReversalsPaise: 0,
    pendingOrFailedExcludedNote: "Pending, processing, failed, and canceled intents are excluded.",
  },
  walletReleases: {
    operationalSupportCreditedPaise: 200000,
    completionReleaseCreditedPaise: 800000,
    totalCreditedPaise: 1000000,
    remainingAllocationPaise: 0,
    transactions: [],
  },
  reconciliationWarnings: [],
};

const sampleProviders: AdminProviderFinanceOverviewItem[] = [
  {
    providerUserId: "prov-1",
    providerName: "AlphaCivic",
    fullName: "Alpha Director",
    providerType: "NGO",
    selectedProjectCount: 2,
    communityProjectCount: 1,
    ngoOwnFundedProjectCount: 1,
    totalSelectedCommunityBudgetPaise: 1000000,
    operationalSupportCreditedPaise: 200000,
    completionReleasesCreditedPaise: 800000,
    totalWalletCreditsPaise: 1000000,
    expectedRemainingReleasesPaise: 0,
    currentWalletBalancePaise: 1000000,
    expectedWalletBalancePaise: 1000000,
    isWalletReconciled: true,
    hasMissingCreditAnomaly: false,
  },
];

const sampleProviderDetail: AdminProviderFinanceDetail = {
  provider: sampleProviders[0],
  walletReconciliationWarnings: [],
  projects: [],
  recentTransactions: [],
};

describe("AdminPlatformRevenuePage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedService.getOverview.mockResolvedValue(sampleOverview);
    mockedService.getIssues.mockResolvedValue({
      items: sampleIssues,
      pagination: {
        page: 1,
        pageSize: 10,
        totalItems: 2,
        totalPages: 1,
      },
    });
    mockedService.getIssueDetail.mockResolvedValue(sampleIssueDetail);
    mockedService.getProviders.mockResolvedValue({
      items: sampleProviders,
      pagination: {
        page: 1,
        pageSize: 10,
        totalItems: 1,
        totalPages: 1,
      },
    });
    mockedService.getProviderDetail.mockResolvedValue(sampleProviderDetail);
  });

  it("renders earned vs potential fees, separate provider wallet allocations, fallback date notice, and approved terminology", async () => {
    render(
      <MemoryRouter>
        <AdminPlatformRevenuePage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Platform Revenue")).toBeInTheDocument();
    });

    expect(screen.getByText("Platform Fees Earned")).toBeInTheDocument();
    expect(screen.getByText("Potential Platform Fees")).toBeInTheDocument();
    expect(screen.getByText("Recorded Platform Fee Reversals")).toBeInTheDocument();
    expect(screen.getByText("Net Recognized Platform Fees")).toBeInTheDocument();
    expect(screen.getByText("Provider Wallet Allocations (Not Platform Revenue)")).toBeInTheDocument();
    expect(screen.getByText(/2 historical projects use fallback recognition dates/i)).toBeInTheDocument();
    expect(
      screen.getByText(/shown before Stripe processing fees and operating costs/i)
    ).toBeInTheDocument();

    // Prohibited phrasing must never appear
    expect(screen.queryByText(/\b(Net Profit|Cash Settled|Bank Revenue|Withdrawable Revenue)\b/i)).toBeNull();
  });

  it("allows drilling down into Issue Revenue Drawer and switching to Provider Financial Overview", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <AdminPlatformRevenuePage />
      </MemoryRouter>
    );

    const issueTitle = await screen.findByText("Central Park Illumination");
    await user.click(issueTitle);

    await waitFor(() => {
      expect(mockedService.getIssueDetail).toHaveBeenCalledWith(
        "issue-earned-1",
        expect.any(AbortSignal)
      );
    });

    await user.click(screen.getByRole("button", { name: "Provider Financial Overview" }));
    await waitFor(() => {
      expect(mockedService.getProviders).toHaveBeenCalled();
    });

    const providerRow = await screen.findByText("Alpha Director • NGO");
    await user.click(providerRow);
    await waitFor(() => {
      expect(mockedService.getProviderDetail).toHaveBeenCalledWith(
        "prov-1",
        expect.any(AbortSignal)
      );
    });
  });

  it("displays loading and error states cleanly when overview API fails", async () => {
    mockedService.getOverview.mockRejectedValueOnce({
      response: { data: { message: "Database temporarily unavailable" } },
    });

    render(
      <MemoryRouter>
        <AdminPlatformRevenuePage />
      </MemoryRouter>
    );

    expect(await screen.findByText("Database temporarily unavailable")).toBeInTheDocument();
  });
});
