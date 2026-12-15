import type { ReactNode } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { ProviderDashboardPage } from "../ProviderDashboardPage";
import * as providerDashboardService from "../../services/providerDashboardService";
import type { ProviderDashboardData } from "../../types/providerDashboardTypes";

vi.mock("../../components/workspace/ProviderLayout", () => ({
  default: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

vi.mock("../../services/providerDashboardService", () => ({
  getProviderDashboard: vi.fn(),
}));

const mockedGetDashboard = vi.mocked(providerDashboardService.getProviderDashboard);

const sampleDashboard: ProviderDashboardData = {
  serverNow: "2026-06-15T10:00:00.000Z",
  providerDisplayName: "JanFix Ops Trust",
  kpis: {
    actionRequiredCount: 2,
    upcomingScheduledCount: 1,
    ongoingWorkCount: 1,
    awaitingAdminDecisionCount: 1,
    walletBalancePaise: 250000,
    completedWalletTransactionsCount: 2,
  },
  actionRequiredItems: [
    {
      id: "iss-delayed",
      title: "Delayed Culvert Repair",
      description: "Delayed culvert work",
      category: "cat-1",
      categoryName: "Drainage",
      location: { address: "MG Road", city: "Kochi", coordinates: { latitude: 10, longitude: 76 } },
      images: [],
      visibility: "PUBLIC",
      isCommunityIssue: false,
      status: "PLANNED",
      createdBy: "cit-1",
      executionDetails: {
        executionStatus: "DELAYED",
        activeSchedule: {
          version: 1,
          scheduledStartAt: "2026-06-15T03:30:00.000Z",
          scheduledCompletionAt: "2026-06-15T11:30:00.000Z",
          scheduledDate: "2026-06-15",
          dateKey: "2026-06-15",
          timeOfDay: "09:00",
          completionTimeOfDay: "17:00",
          timezone: "Asia/Kolkata",
          source: "ORIGINAL_PROPOSAL",
          setAt: "2026-06-13T00:00:00.000Z",
        },
      },
      priorityRank: 1,
      priorityActionType: "DELAYED_WORK",
      nextActionLabel: "Start Delayed Work",
      workBucket: "ACTION_REQUIRED",
      actionEligibility: {
        canStartWork: true,
        canRequestPostponement: false,
        canReschedule: false,
        canSubmitCompletion: false,
        canSubmitExpectedStartDate: false,
        canManageNoc: false,
      },
      linkTo: "/provider/assigned-work?executionStatus=DELAYED",
    },
    {
      id: "iss-comp-rejected",
      title: "Streetlight Replacement",
      description: "Fix poles",
      category: "cat-1",
      categoryName: "Lighting",
      location: { address: "Park St", city: "Kochi", coordinates: { latitude: 10, longitude: 76 } },
      images: [],
      visibility: "PUBLIC",
      isCommunityIssue: false,
      status: "PLANNED",
      createdBy: "cit-1",
      executionDetails: {
        executionStatus: "ONGOING",
        actualStartedAt: "2026-06-15T03:30:00.000Z",
        completionStatus: "REJECTED",
        completionRejectionReason: "Upload clear completed fixture photo",
        activeSchedule: {
          version: 1,
          scheduledStartAt: "2026-06-15T03:30:00.000Z",
          scheduledCompletionAt: "2026-06-15T09:00:00.000Z",
          scheduledDate: "2026-06-15",
          dateKey: "2026-06-15",
          timeOfDay: "09:00",
          completionTimeOfDay: "14:30",
          timezone: "Asia/Kolkata",
          source: "ORIGINAL_PROPOSAL",
          setAt: "2026-06-13T00:00:00.000Z",
        },
      },
      priorityRank: 4,
      priorityActionType: "COMPLETION_PROOF_UPDATE",
      nextActionLabel: "Resubmit Completion Proof",
      workBucket: "ACTION_REQUIRED",
      actionEligibility: {
        canStartWork: false,
        canRequestPostponement: false,
        canReschedule: false,
        canSubmitCompletion: true,
        canSubmitExpectedStartDate: false,
        canManageNoc: false,
      },
      linkTo: "/provider/assigned-work?executionStatus=ONGOING",
    },
  ],
  workBuckets: {
    upcomingScheduled: [],
    rescheduled: [
      {
        id: "iss-resched",
        title: "Rescheduled Drain Desilting",
        description: "Rescheduled work",
        category: "cat-1",
        categoryName: "Drainage",
        location: { address: "2nd Cross", city: "Bengaluru", coordinates: { latitude: 12, longitude: 77 } },
        images: [],
        visibility: "PUBLIC",
        isCommunityIssue: false,
        status: "PLANNED",
        createdBy: "cit-1",
        activeScheduleVersion: 2,
        scheduledStartAt: "2026-06-20T04:30:00.000Z",
        scheduledCompletionAt: "2026-06-20T12:30:00.000Z",
        executionDetails: {
          executionStatus: "RESCHEDULED",
          originalSchedule: {
            version: 1,
            scheduledStartAt: "2026-06-16T03:30:00.000Z",
            scheduledDate: "2026-06-16",
            dateKey: "2026-06-16",
            timeOfDay: "09:00",
            completionTimeOfDay: "17:00",
            timezone: "Asia/Kolkata",
            source: "ORIGINAL_PROPOSAL",
            setAt: "2026-06-10T00:00:00.000Z",
          },
          activeSchedule: {
            version: 2,
            scheduledStartAt: "2026-06-20T04:30:00.000Z",
            scheduledCompletionAt: "2026-06-20T12:30:00.000Z",
            scheduledDate: "2026-06-20",
            dateKey: "2026-06-20",
            timeOfDay: "10:00",
            completionTimeOfDay: "18:00",
            timezone: "Asia/Kolkata",
            source: "PROVIDER_RESCHEDULE",
            setAt: "2026-06-15T00:00:00.000Z",
          },
        },
        workBucket: "RESCHEDULED",
        actionEligibility: {
          canStartWork: false,
          canRequestPostponement: false,
          canReschedule: false,
          canSubmitCompletion: false,
          canSubmitExpectedStartDate: false,
          canManageNoc: false,
        },
        linkTo: "/provider/assigned-work?executionStatus=RESCHEDULED",
      },
    ],
    ongoing: [
      {
        id: "iss-ongoing-locked",
        title: "Ongoing Pipeline Seal",
        description: "Before completion time",
        category: "cat-1",
        categoryName: "Water",
        location: { address: "3rd Main", city: "Kochi", coordinates: { latitude: 10, longitude: 76 } },
        images: [],
        visibility: "PUBLIC",
        isCommunityIssue: false,
        status: "PLANNED",
        createdBy: "cit-1",
        executionDetails: {
          executionStatus: "ONGOING",
          actualStartedAt: "2026-06-15T05:00:00.000Z",
          activeSchedule: {
            version: 1,
            scheduledStartAt: "2026-06-15T05:00:00.000Z",
            scheduledCompletionAt: "2026-06-15T16:30:00.000Z",
            scheduledDate: "2026-06-15",
            dateKey: "2026-06-15",
            timeOfDay: "10:30",
            completionTimeOfDay: "22:00",
            timezone: "Asia/Kolkata",
            source: "ORIGINAL_PROPOSAL",
            setAt: "2026-06-13T00:00:00.000Z",
          },
        },
        workBucket: "ONGOING",
        actionEligibility: {
          canStartWork: false,
          canRequestPostponement: false,
          canReschedule: false,
          canSubmitCompletion: false,
          canSubmitExpectedStartDate: false,
          canManageNoc: false,
        },
        linkTo: "/provider/assigned-work?executionStatus=ONGOING",
      },
    ],
    postponementRequested: [],
    awaitingCompletionReview: [
      {
        id: "iss-awaiting-rev",
        title: "Awaiting Review Bridge",
        description: "Pending admin completion check",
        category: "cat-1",
        categoryName: "Roads",
        location: { address: "North Ave", city: "Kochi", coordinates: { latitude: 10, longitude: 76 } },
        images: [],
        visibility: "PUBLIC",
        isCommunityIssue: false,
        status: "PLANNED",
        createdBy: "cit-1",
        executionDetails: {
          executionStatus: "ONGOING",
          completionStatus: "PENDING",
          completionSubmittedAt: "2026-06-15T09:00:00.000Z",
        },
        workBucket: "AWAITING_COMPLETION_REVIEW",
        actionEligibility: {
          canStartWork: false,
          canRequestPostponement: false,
          canReschedule: false,
          canSubmitCompletion: false,
          canSubmitExpectedStartDate: false,
          canManageNoc: false,
        },
        linkTo: "/provider/assigned-work?executionStatus=ONGOING",
      },
    ],
    awaitingAdminOther: [],
    ngoOwnFundedPlanned: [],
  },
  opportunities: [
    {
      id: "opp-priv-verified",
      title: "Private Verified Compound Wall",
      description: "Needs repair",
      category: "cat-1",
      categoryName: "Roads",
      location: { address: "Lane 9", city: "Kochi", coordinates: { latitude: 10, longitude: 76 } },
      visibility: "PRIVATE",
      status: "VERIFIED",
      proposalWindowStatus: "OPEN",
      proposalDeadlineAt: "2026-06-20T10:00:00.000Z",
      isCommunityIssue: false,
      hasSubmittedProposal: false,
      proposalCount: 1,
      images: [],
      createdAt: "2026-06-14T10:00:00.000Z",
    },
  ],
  recentActivity: [
    {
      id: "notif-1",
      type: "OPERATIONAL_SUPPORT_RELEASED",
      title: "Support Credited",
      message: "₹1,000.00 released to wallet",
      issueId: "iss-delayed",
      isRead: false,
      createdAt: "2026-06-15T09:30:00.000Z",
    },
  ],
  financialSummary: {
    walletBalancePaise: 250000,
    totalCreditedPaise: 250000,
    completedWalletTransactionsCount: 2,
    expectedRemainingReleasesPaise: 400000,
    expectedOperationalSupportPaise: 0,
    expectedCompletionReleasePaise: 400000,
    isReconciled: false,
    reconciliationWarnings: ["Stored wallet differs by ₹10.00"],
    recentTransactions: [
      {
        id: "tx-1",
        issueId: "iss-delayed",
        issueTitle: "Delayed Culvert Repair",
        type: "OPERATIONAL_SUPPORT",
        amountPaise: 150000,
        status: "COMPLETED",
        description: "Operational support",
        createdAt: "2026-06-15T08:00:00.000Z",
      },
    ],
    disclaimer: "Internal JanFix wallet credits only — bank/UPI withdrawals are not supported.",
  },
};

describe("ProviderDashboardPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows loading state initially and recovers on error retry", async () => {
    mockedGetDashboard.mockRejectedValueOnce({
      response: { data: { message: "Dashboard temporarily unavailable" } },
    });

    render(
      <MemoryRouter>
        <ProviderDashboardPage />
      </MemoryRouter>
    );

    expect(screen.getByText(/Loading Service Provider Command Centre/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText("Dashboard temporarily unavailable")).toBeInTheDocument();
    });

    mockedGetDashboard.mockResolvedValueOnce(sampleDashboard);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /Retry/i }));

    await waitFor(() => {
      expect(screen.getByText("JanFix Ops Trust")).toBeInTheDocument();
    });
  });

  it("renders KPI links, exclusive tabs, active rescheduled date, completion eligibility, private opportunities & reconciliation notice", async () => {
    mockedGetDashboard.mockResolvedValueOnce(sampleDashboard);
    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <ProviderDashboardPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Service Provider Command Centre")).toBeInTheDocument();
    });

    // KPI navigation links
    expect(screen.getByRole("link", { name: /Action Required: 2/i })).toHaveAttribute(
      "href",
      "/provider/assigned-work"
    );
    expect(screen.getByRole("link", { name: /Upcoming Scheduled: 1/i })).toHaveAttribute(
      "href",
      "/provider/assigned-work?executionStatus=UPCOMING"
    );
    expect(screen.getByRole("link", { name: /Ongoing Work: 1/i })).toHaveAttribute(
      "href",
      "/provider/assigned-work?executionStatus=ONGOING"
    );
    expect(screen.getByRole("link", { name: /Internal Wallet Balance/i })).toHaveAttribute(
      "href",
      "/provider/wallet"
    );

    // Priority actions + completion rejection reason + eligible CTA
    expect(screen.getAllByText("Delayed Culvert Repair").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole("button", { name: /Resume & Start Work/i })).toBeInTheDocument();
    expect(screen.getByText(/Upload clear completed fixture photo/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Update Completion Proof/i })).toBeInTheDocument();

    // Rescheduled tab displays activeSchedule 20 Jun (10:00 - 18:00 IST), NEVER obsolete original 16 Jun
    await user.click(screen.getByRole("tab", { name: /Rescheduled/i }));
    expect(screen.getByText("Rescheduled Drain Desilting")).toBeInTheDocument();
    expect(screen.getByText(/Active Schedule v2/i)).toBeInTheDocument();
    expect(screen.getByText(/20 Jun 2026 \(10:00 – 18:00 IST\)/i)).toBeInTheDocument();
    expect(screen.queryByText(/16 Jun 2026/)).not.toBeInTheDocument();

    // Ongoing tab holds locked project with NO completion CTA button exposed before eligible
    await user.click(screen.getByRole("tab", { name: /Ongoing Work/i }));
    expect(screen.getByText("Ongoing Pipeline Seal")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Submit Completion Proof/i })).not.toBeInTheDocument();

    // Verified private opportunity rendered with backend visibility
    expect(screen.getByText("Private Verified Compound Wall")).toBeInTheDocument();
    expect(screen.getByText("Verified Private")).toBeInTheDocument();

    // Financial reconciliation warning + mandatory internal wallet disclaimer
    expect(screen.getByText(/Wallet Reconciliation Notice/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Internal JanFix wallet credits only — bank\/UPI withdrawals are not supported\./i)
    ).toBeInTheDocument();
  });

  it("renders helpful empty states when provider has no active work, opportunities, or notifications", async () => {
    mockedGetDashboard.mockResolvedValueOnce({
      ...sampleDashboard,
      kpis: {
        actionRequiredCount: 0,
        upcomingScheduledCount: 0,
        ongoingWorkCount: 0,
        awaitingAdminDecisionCount: 0,
        walletBalancePaise: 0,
        completedWalletTransactionsCount: 0,
      },
      actionRequiredItems: [],
      workBuckets: {
        upcomingScheduled: [],
        rescheduled: [],
        ongoing: [],
        postponementRequested: [],
        awaitingCompletionReview: [],
        awaitingAdminOther: [],
        ngoOwnFundedPlanned: [],
      },
      opportunities: [],
      recentActivity: [],
      financialSummary: {
        ...sampleDashboard.financialSummary,
        isReconciled: true,
        reconciliationWarnings: [],
        recentTransactions: [],
      },
    });

    render(
      <MemoryRouter>
        <ProviderDashboardPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/No pending actions required right now/i)).toBeInTheDocument();
    });
    expect(
      screen.getByText(/No open verified issue opportunities match your service categories right now\./i)
    ).toBeInTheDocument();
    expect(screen.getByText(/No recent provider notifications yet\./i)).toBeInTheDocument();
    expect(screen.queryByText(/Wallet Reconciliation Notice/i)).not.toBeInTheDocument();
  });
});
