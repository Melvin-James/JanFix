import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import toast from "react-hot-toast";
import { AdminProviderReleasesPage } from "../AdminProviderReleasesPage";
import {
  adminExecutionService,
  type AdminAwaitingCompletionItem,
  type AdminFundReleaseItem,
  type AdminProviderReleasesSummary,
  type AdminReleaseHistoryItem,
} from "../../services/adminExecutionService";

vi.mock("react-hot-toast", () => ({
  default: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("../../services/adminExecutionService", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../services/adminExecutionService")>();
  return {
    ...actual,
    adminExecutionService: {
      ...actual.adminExecutionService,
      getProviderReleasesSummary: vi.fn(),
      getReadyToRelease: vi.fn(),
      getAwaitingCompletion: vi.fn(),
      getReleaseHistory: vi.fn(),
      releaseOperationalSupport: vi.fn(),
      reviewPostponement: vi.fn(),
    },
  };
});

const mockedService = vi.mocked(adminExecutionService);
const mockedToast = vi.mocked(toast);

const sampleReadyItem: AdminFundReleaseItem = {
  id: "issue-1",
  createdBy: "citizen-1",
  title: "Public Park Cleaning",
  description: "Full cleanup of Ward 9 public park.",
  category: "cat-1",
  categoryName: "Sanitation",
  images: [],
  visibility: "PUBLIC",
  location: {
    address: "12 Park Road",
    locality: "Indiranagar",
    city: "Bengaluru",
    coordinates: { latitude: 12.97, longitude: 77.59 },
  },
  status: "GOAL_REACHED",
  selectedProposalId: "prop-1",
  fundingSnapshot: {
    fundingType: "COMMUNITY_FUNDING",
    providerBudgetPaise: 1000000,
    providerBudgetRupees: 10000,
    platformFeeRatePercent: 5,
    platformFeePaise: 50000,
    platformFeeRupees: 500,
    fundingTargetPaise: 1050000,
    fundingTargetRupees: 10500,
    amountRaisedPaise: 1050000,
    amountRaisedRupees: 10500,
    operationalSupportPercent: 20,
    finalReleasePercent: 80,
    operationalSupportPaise: 200000,
    operationalSupportRupees: 2000,
    finalReleasePaise: 800000,
    finalReleaseRupees: 8000,
    selectedProposalId: "prop-1",
    selectedAt: "2026-12-01T10:00:00.000Z",
  },
  executionDetails: {
    expectedStartDate: "2026-12-20T00:00:00.000Z",
    expectedStartDateSubmittedAt: "2026-12-10T09:00:00.000Z",
  },
  selectedProvider: {
    id: "provider-1",
    fullName: "Ravi Kumar",
    displayName: "Green Earth NGO",
    providerType: "NGO",
    organizationName: "Green Earth NGO",
    teamSize: 8,
  },
};

const sampleAwaitingItem: AdminAwaitingCompletionItem = {
  ...sampleReadyItem,
  status: "PLANNED",
  fundingSnapshot: {
    ...sampleReadyItem.fundingSnapshot!,
    operationalSupportReleasedAt: "2026-12-12T10:00:00.000Z",
  },
  executionDetails: {
    ...sampleReadyItem.executionDetails,
    plannedAt: "2026-12-12T10:00:00.000Z",
    completionStatus: "PENDING",
    completionSubmittedAt: "2026-12-15T12:00:00.000Z",
    completionProofs: [
      {
        key: "proofs/1.jpg",
        url: "https://cdn.example.com/proofs/1.jpg",
        originalName: "proof1.jpg",
        mimeType: "image/jpeg",
        size: 1024,
      },
    ],
  },
  operationalSupportTransaction: {
    id: "tx-op-1",
    amountPaise: 200000,
    amountRupees: 2000,
    status: "COMPLETED",
    description: "Operational support released for Public Park Cleaning",
    createdAt: "2026-12-12T10:00:00.000Z",
    releasedById: "admin-1",
    releasedByName: "Priya Admin",
  },
};

const sampleHistoryTransactions: AdminReleaseHistoryItem[] = [
  {
    id: "tx-op-1",
    type: "OPERATIONAL_SUPPORT",
    direction: "CREDIT",
    status: "COMPLETED",
    amountPaise: 200000,
    amountRupees: 2000,
    description: "Operational support released for Public Park Cleaning",
    createdAt: "2026-12-12T10:00:00.000Z",
    proposalId: "prop-1",
    provider: {
      id: "provider-1",
      displayName: "Green Earth NGO",
      providerType: "NGO",
    },
    issue: {
      id: "issue-1",
      title: "Public Park Cleaning",
      status: "PLANNED",
    },
    releasedBy: {
      id: "admin-1",
      fullName: "Priya Admin",
    },
  },
  {
    id: "tx-comp-1",
    type: "COMPLETION_RELEASE",
    direction: "CREDIT",
    status: "COMPLETED",
    amountPaise: 800000,
    amountRupees: 8000,
    description: "Final completion release credited for Streetlight Repair",
    createdAt: "2026-12-11T14:00:00.000Z",
    proposalId: "prop-2",
    provider: {
      id: "provider-2",
      displayName: "Urban Civic Works",
      providerType: "INDIVIDUAL",
    },
    issue: {
      id: "issue-2",
      title: "Streetlight Repair",
      status: "RESOLVED",
    },
    releasedBy: {
      id: "admin-1",
      fullName: "Priya Admin",
    },
  },
];

const defaultSummary: AdminProviderReleasesSummary = {
  readyToReleaseCount: 1,
  awaitingCompletionCount: 2,
  totalReleasedPaise: 1000000,
  totalReleasedRupees: 10000,
  totalTransactionsCount: 2,
  operationalSupportReleasedPaise: 200000,
  completionReleasePaise: 800000,
};

function renderPage(initialEntry = "/admin/provider-releases") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <AdminProviderReleasesPage />
    </MemoryRouter>
  );
}

describe("AdminProviderReleasesPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedService.getProviderReleasesSummary.mockResolvedValue(defaultSummary);
    mockedService.getReadyToRelease.mockResolvedValue({
      issues: [sampleReadyItem],
      pagination: { page: 1, pageSize: 10, totalItems: 1, totalPages: 1 },
    });
    mockedService.getAwaitingCompletion.mockResolvedValue({
      issues: [sampleAwaitingItem],
      pagination: { page: 1, pageSize: 10, totalItems: 1, totalPages: 1 },
    });
    mockedService.getReleaseHistory.mockResolvedValue({
      transactions: sampleHistoryTransactions,
      pagination: { page: 1, pageSize: 10, totalItems: 2, totalPages: 1 },
    });
  });

  it("1-3. renders page, summary counts, and Ready to Release eligible issues", async () => {
    renderPage();

    expect(
      screen.getByRole("heading", { name: "Provider Releases" })
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText("₹10,000")).toBeInTheDocument();
    });

    expect(screen.getByText("Public Park Cleaning")).toBeInTheDocument();
    expect(screen.getByText("Green Earth NGO")).toBeInTheDocument();
    expect(screen.getByText("₹2,000")).toBeInTheDocument();
    expect(screen.getByText("GOAL_REACHED")).toBeInTheDocument();
  });

  it("4-5. expands/collapses accordion and displays saved financial snapshot values", async () => {
    const user = userEvent.setup();
    renderPage();

    const rowToggle = await screen.findByRole("button", {
      name: /Public Park Cleaning/i,
    });
    expect(rowToggle).toHaveAttribute("aria-expanded", "false");

    await user.click(rowToggle);
    expect(rowToggle).toHaveAttribute("aria-expanded", "true");

    expect(
      screen.getByText("Financial Breakdown (Saved Snapshot)")
    ).toBeInTheDocument();
    expect(screen.getAllByText("₹10,000").length).toBeGreaterThanOrEqual(2); // providerBudgetPaise + summary total
    expect(screen.getByText("₹500")).toBeInTheDocument(); // platformFeePaise
    expect(screen.getAllByText("₹10,500").length).toBeGreaterThanOrEqual(2); // target & raised
    expect(screen.getByText("20%")).toBeInTheDocument();
    expect(screen.getByText("80%")).toBeInTheDocument();
    expect(screen.getAllByText("₹8,000").length).toBeGreaterThanOrEqual(1);

    await user.click(rowToggle);
    expect(rowToggle).toHaveAttribute("aria-expanded", "false");
  });

  it("6-11. confirms release, disables submit while pending, shows toast, removes from Ready, and updates Awaiting Completion", async () => {
    const user = userEvent.setup();

    let resolveRelease: (val: unknown) => void;
    const pendingPromise = new Promise((res) => {
      resolveRelease = res;
    });
    mockedService.releaseOperationalSupport.mockReturnValueOnce(
      pendingPromise as ReturnType<typeof adminExecutionService.releaseOperationalSupport>
    );

    renderPage();

    const rowToggle = await screen.findByRole("button", {
      name: /Public Park Cleaning/i,
    });
    await user.click(rowToggle);

    const releaseBtn = screen.getByRole("button", {
      name: /Release Operational Support/i,
    });
    await user.click(releaseBtn);

    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByText(/You are about to credit ₹2,000 to Green Earth NGO's JanFix wallet/i)
    ).toBeInTheDocument();

    const confirmBtn = within(dialog).getByRole("button", {
      name: "Confirm Release",
    });

    // After release succeeds, Ready to Release returns empty & summary updates
    mockedService.getReadyToRelease.mockResolvedValueOnce({
      issues: [],
      pagination: { page: 1, pageSize: 10, totalItems: 0, totalPages: 0 },
    });
    mockedService.getProviderReleasesSummary.mockResolvedValueOnce({
      ...defaultSummary,
      readyToReleaseCount: 0,
      awaitingCompletionCount: 3,
      totalReleasedPaise: 1200000,
      totalReleasedRupees: 12000,
      totalTransactionsCount: 3,
    });

    await user.click(confirmBtn);

    expect(mockedService.releaseOperationalSupport).toHaveBeenCalledWith(
      "issue-1"
    );
    expect(
      within(dialog).getByRole("button", { name: /Releasing.../i })
    ).toBeDisabled();

    resolveRelease!({
      issue: { ...sampleReadyItem, status: "PLANNED" },
      wallet: { id: "w-1", providerUserId: "provider-1", balancePaise: 200000, totalCreditedPaise: 200000 },
      transaction: { id: "tx-1" },
    });

    await waitFor(() => {
      expect(mockedToast.success).toHaveBeenCalledWith(
        "Operational support successfully credited to the provider's wallet."
      );
    });

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(
        screen.getByText(/No projects are currently ready for operational support release/i)
      ).toBeInTheDocument();
    });

    // Switch to Tab 2: Awaiting Completion
    const awaitingTab = screen.getByRole("tab", { name: /Awaiting Completion/i });
    await user.click(awaitingTab);

    await waitFor(() => {
      expect(screen.getByText("Public Park Cleaning")).toBeInTheDocument();
      expect(screen.getByText("Proof Pending Review")).toBeInTheDocument();
    });

    // Expand Awaiting Completion row and check Completion Review link
    const awaitingRow = screen.getByRole("button", {
      name: /Public Park Cleaning/i,
    });
    await user.click(awaitingRow);
    expect(
      screen.getByRole("link", { name: /Review Completion Proof/i })
    ).toHaveAttribute("href", "/admin/issues/issue-1");
  });

  it("12-13. handles failed and already-released (409) errors gracefully and refreshes listing", async () => {
    const user = userEvent.setup();
    mockedService.releaseOperationalSupport.mockRejectedValueOnce({
      response: {
        status: 409,
        data: {
          message: "Operational support has already been released for this issue.",
        },
      },
    });

    renderPage();
    await user.click(
      await screen.findByRole("button", { name: /Public Park Cleaning/i })
    );
    await user.click(
      screen.getByRole("button", { name: /Release Operational Support/i })
    );

    mockedService.getReadyToRelease.mockResolvedValueOnce({
      issues: [],
      pagination: { page: 1, pageSize: 10, totalItems: 0, totalPages: 0 },
    });

    await user.click(screen.getByRole("button", { name: "Confirm Release" }));

    await waitFor(() => {
      expect(mockedToast.error).toHaveBeenCalledWith(
        "Operational support has already been released for this issue."
      );
    });
    expect(
      within(screen.getByRole("dialog")).getByText(
        "Operational support has already been released for this issue."
      )
    ).toBeInTheDocument();
    expect(mockedService.getReadyToRelease).toHaveBeenCalledTimes(2);
  });

  it("14-15. displays Release History transaction types/amounts and supports search, filters, pagination, and details modal", async () => {
    const user = userEvent.setup();
    mockedService.getReleaseHistory.mockResolvedValue({
      transactions: sampleHistoryTransactions,
      pagination: { page: 1, pageSize: 10, totalItems: 25, totalPages: 3 },
    });

    renderPage("/admin/provider-releases?tab=history");

    await waitFor(() => {
      const table = screen.getByRole("table");
      expect(within(table).getByText("Operational Support")).toBeInTheDocument();
      expect(within(table).getByText("Completion Release")).toBeInTheDocument();
      expect(within(table).getByText("₹2,000")).toBeInTheDocument();
      expect(within(table).getByText("₹8,000")).toBeInTheDocument();
    });

    // View details modal
    const viewButtons = screen.getAllByRole("button", { name: /View details/i });
    await user.click(viewButtons[0]);
    expect(
      screen.getByText("Wallet Release Transaction Details")
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Close" }));

    // Filter by release type
    const selects = screen.getAllByRole("combobox");
    await user.selectOptions(selects[0], "COMPLETION_RELEASE");
    await waitFor(() => {
      expect(mockedService.getReleaseHistory).toHaveBeenLastCalledWith(
        expect.objectContaining({ type: "COMPLETION_RELEASE", page: 1 }),
        expect.any(AbortSignal)
      );
    });

    // Search
    const searchInput = screen.getByPlaceholderText(
      /Search by issue title or provider/i
    );
    await user.type(searchInput, "Streetlight");
    await waitFor(
      () => {
        expect(mockedService.getReleaseHistory).toHaveBeenLastCalledWith(
          expect.objectContaining({ search: "Streetlight" }),
          expect.any(AbortSignal)
        );
      },
      { timeout: 1500 }
    );

    // Pagination Next button
    const nextBtn = screen.getByRole("button", { name: "Next" });
    await user.click(nextBtn);
    await waitFor(() => {
      expect(mockedService.getReleaseHistory).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 2 }),
        expect.any(AbortSignal)
      );
    });
  });

  it("16. handles loading, error, and empty states properly", async () => {
    // Loading state
    mockedService.getReadyToRelease.mockReturnValueOnce(new Promise(() => {}));
    renderPage();
    expect(
      screen.getByText(/Loading projects ready for operational support release/i)
    ).toBeInTheDocument();

    // Error state
    mockedService.getReadyToRelease.mockRejectedValueOnce({
      response: { data: { message: "Database connection failed" } },
    });
    renderPage();
    await waitFor(() => {
      expect(screen.getByText("Database connection failed")).toBeInTheDocument();
    });

    // Empty state
    mockedService.getReadyToRelease.mockResolvedValueOnce({
      issues: [],
      pagination: { page: 1, pageSize: 10, totalItems: 0, totalPages: 0 },
    });
    renderPage();
    await waitFor(() => {
      expect(
        screen.getByText(
          /No projects are currently ready for operational support release/i
        )
      ).toBeInTheDocument();
    });
  });

  it("17. filters Awaiting Completion by execution status and validates mandatory decision message on postponement review", async () => {
    const user = userEvent.setup();
    const pendingPostponeItem: AdminAwaitingCompletionItem = {
      ...sampleAwaitingItem,
      executionDetails: {
        ...sampleAwaitingItem.executionDetails,
        executionStatus: "POSTPONEMENT_REQUESTED",
        originalSchedule: {
          scheduledStartAt: "2030-06-15T03:30:00.000Z",
          dateKey: "2030-06-15",
          timeOfDay: "09:00",
          timezone: "Asia/Kolkata",
          source: "PROPOSAL",
          setAt: "2030-06-10T10:00:00.000Z",
        },
        activeSchedule: {
          scheduledStartAt: "2030-06-15T03:30:00.000Z",
          dateKey: "2030-06-15",
          timeOfDay: "09:00",
          timezone: "Asia/Kolkata",
          source: "PROPOSAL",
          setAt: "2030-06-10T10:00:00.000Z",
        },
        activePostponementRequest: {
          requestId: "req-1",
          requestedBy: "provider-1",
          requestedAt: "2030-06-14T10:00:00.000Z",
          referencedScheduleStartAt: "2030-06-15T03:30:00.000Z",
          reason: "Heavy monsoon flooding along access road.",
          proofDocument: {
            key: "issues/postponement-evidence/flood.pdf",
            url: "https://signed.example.com/flood.pdf",
            originalName: "flood.pdf",
            mimeType: "application/pdf",
            size: 1024,
          },
          previousExecutionStatus: "UPCOMING",
          status: "PENDING",
        },
      },
    };

    mockedService.getAwaitingCompletion.mockResolvedValue({
      issues: [pendingPostponeItem],
      pagination: { page: 1, pageSize: 10, totalItems: 1, totalPages: 1 },
    });
    mockedService.reviewPostponement.mockResolvedValueOnce({
      ...pendingPostponeItem,
      executionDetails: {
        ...pendingPostponeItem.executionDetails,
        executionStatus: "POSTPONED",
      },
    });

    renderPage();

    const awaitingTab = await screen.findByRole("tab", {
      name: /Awaiting Completion/i,
    });
    await user.click(awaitingTab);

    await waitFor(() => {
      expect(screen.getByText("POSTPONEMENT_REQUESTED")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: "Delayed" }));
    await waitFor(() => {
      expect(mockedService.getAwaitingCompletion).toHaveBeenLastCalledWith(
        expect.objectContaining({ executionStatus: "DELAYED" }),
        expect.any(AbortSignal)
      );
    });

    // Expand accordion and test postponement review modal
    await user.click(screen.getByRole("button", { name: /Public Park Cleaning/i }));
    expect(
      screen.getByText("Heavy monsoon flooding along access road.")
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: /Approve Postponement/i })
    );
    const dialog = screen.getByRole("dialog");
    await user.click(
      within(dialog).getByRole("button", { name: /Confirm Approval/i })
    );
    expect(
      within(dialog).getByText(/explanatory decision message is required/i)
    ).toBeInTheDocument();
    expect(mockedService.reviewPostponement).not.toHaveBeenCalled();

    await user.type(
      within(dialog).getByLabelText(/Decision Message/i),
      "Verified flood report; approved for rescheduling."
    );
    await user.click(
      within(dialog).getByRole("button", { name: /Confirm Approval/i })
    );

    await waitFor(() => {
      expect(mockedService.reviewPostponement).toHaveBeenCalledWith(
        "issue-1",
        "APPROVE",
        "Verified flood report; approved for rescheduling."
      );
    });
  });
});
