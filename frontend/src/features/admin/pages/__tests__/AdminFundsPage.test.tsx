import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AdminFundsPage } from "../AdminFundsPage";
import {
  adminFundsService,
  type JanFixFundsIssueGroup,
  type JanFixFundsSummary,
} from "../../services/adminFundsService";

vi.mock("react-hot-toast", () => ({
  default: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("../../services/adminFundsService", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../services/adminFundsService")>();
  return {
    ...actual,
    adminFundsService: {
      ...actual.adminFundsService,
      getSummary: vi.fn(),
      getIssueGroups: vi.fn(),
      getIssueTransactions: vi.fn(),
    },
  };
});

const mockedService = vi.mocked(adminFundsService);

const sampleSummary: JanFixFundsSummary = {
  totalContributionCreditsPaise: 1837500, // Deliberately mismatched stale field to prove UI binds to totalAmountContributedPaise
  totalReversalsPaise: 0,
  totalSuccessfulContributions: 4,
  totalAmountContributedPaise: 1522500, // ₹15,225
  fundedIssueCount: 1,
  platformFeeCollectedPaise: 72500, // ₹725
  potentialPlatformFeePaise: 0,
  fundedProviderBudgetPaise: 1450000, // ₹14,500
  operationalSupportCreditedPaise: 290000, // ₹2,900
  completionReleaseCreditedPaise: 0,
  currency: "inr",
};

const sampleIssues: JanFixFundsIssueGroup[] = [
  {
    id: "issue-waste-pile",
    title: "Waste pile",
    categoryName: "Sanitation",
    location: "Kochi",
    status: "PLANNED",
    fundingType: "COMMUNITY_FUNDING",
    providerBudgetPaise: 1450000,
    platformFeePaise: 72500,
    amountRaisedPaise: 1522500,
    fundingTargetPaise: 1522500,
    successfulContributions: 4,
  },
];

describe("AdminFundsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedService.getSummary.mockResolvedValue(sampleSummary);
    mockedService.getIssueGroups.mockResolvedValue({
      items: sampleIssues,
      totalItems: 1,
      page: 1,
      pageSize: 10,
      totalPages: 1,
    });
  });

  it("renders authoritative Gross Contributions Received, Platform Fee Collected, and Provider Releases Credited independently", async () => {
    render(
      <MemoryRouter>
        <AdminFundsPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Gross Contributions Received")).toBeInTheDocument();
    });

    // Gross Contributions Received card must display totalAmountContributedPaise (₹15,225), not ₹18,375
    const grossCard = screen.getByText("Gross Contributions Received").closest("div");
    expect(grossCard).not.toBeNull();
    expect(grossCard).toHaveTextContent("₹15,225");
    expect(grossCard).not.toHaveTextContent("₹18,375");
    expect(grossCard).toHaveTextContent("4 contributions across 1 projects");

    // Platform Fee Collected card
    const feeCard = screen.getByText("Platform Fee Collected (5%)").closest("div");
    expect(feeCard).not.toBeNull();
    expect(feeCard).toHaveTextContent("₹725");

    // Provider Releases Credited card
    const releasesCard = screen.getByText("Provider Releases Credited").closest("div");
    expect(releasesCard).not.toBeNull();
    expect(releasesCard).toHaveTextContent("₹2,900");
    expect(releasesCard).toHaveTextContent("Op: ₹2,900 • Final: ₹0");

    // Issue row
    expect(screen.getByText("Waste pile")).toBeInTheDocument();
  });
});
