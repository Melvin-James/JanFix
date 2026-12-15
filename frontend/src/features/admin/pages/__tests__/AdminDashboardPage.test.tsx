import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import AdminDashboardPage from "../AdminDashboardPage";
import * as adminDashboardService from "../../services/adminDashboardService";
import type { AdminDashboardData } from "../../types/adminDashboardTypes";

vi.mock("../../services/adminDashboardService", () => ({
  getAdminDashboard: vi.fn(),
}));

const mockedGetAdminDashboard = vi.mocked(adminDashboardService.getAdminDashboard);

const sampleAdminDashboard: AdminDashboardData = {
  serverNow: "2026-07-01T10:00:00.000Z",
  kpis: {
    awaitingVerification: { totalCount: 3, eligibleCount: 2, inWindowCount: 1 },
    closedProposalWindows: { awaitingSelectionCount: 2, zeroProposalExpiredCount: 1 },
    nocReviewsPendingCount: 4,
    readyForOperationalReleaseCount: 1,
    completionAndPostponementReviews: {
      totalUniqueCount: 3,
      completionPendingCount: 2,
      postponementPendingCount: 1,
    },
    delayedAndExceptionalProjects: {
      totalUniqueCount: 2,
      delayedCount: 1,
      missingScheduleCount: 0,
      missingOperationalReleaseCount: 0,
      missingCompletionReleaseCount: 1,
      walletReconciliationDiscrepancyCount: 0,
    },
  },
  secondaryCounts: {
    pendingProviderApplicationsCount: 5,
    resolvedProjectsCount: 18,
  },
  recentReportedIssues: [
    {
      id: "rep-elig",
      title: "Eligible Pothole Issue",
      visibility: "PUBLIC",
      categoryName: "Roads",
      location: { address: "Main Rd", coordinates: { latitude: 10, longitude: 76 } },
      reporterName: "Asha",
      createdAt: "2026-06-30T08:00:00.000Z",
      elapsedMs: 93600000,
      isReviewEligible: true,
      reviewEligibleAt: "2026-07-01T08:00:00.000Z",
      remainingInteractionMs: 0,
      linkTo: "/admin/issues/rep-elig",
    },
    {
      id: "rep-win",
      title: "Fresh In-Window Private Leak",
      visibility: "PRIVATE",
      categoryName: "Water",
      location: { address: "2nd Cross", coordinates: { latitude: 10, longitude: 76 } },
      reporterName: "Babu",
      createdAt: "2026-07-01T09:57:00.000Z",
      elapsedMs: 180000,
      isReviewEligible: false,
      reviewEligibleAt: "2026-07-01T10:02:00.000Z",
      remainingInteractionMs: 120000,
      linkTo: "/admin/issues/rep-win",
    },
  ],
  closedProposalWindows: {
    awaitingSelection: [
      {
        issueId: "cw-1",
        title: "Drainage Desilting Tender",
        categoryName: "Drainage",
        submittedProposalCount: 3,
        proposalDeadlineAt: "2026-06-30T10:00:00.000Z",
        timeSinceDeadlineMs: 86400000,
        hasProposals: true,
        selectionStatusLabel: "Awaiting Selection",
        linkTo: "/admin/proposals/issues/cw-1",
      },
    ],
    noProposals: [
      {
        issueId: "cw-zero",
        title: "Remote Footbridge Paint",
        categoryName: "Bridges",
        submittedProposalCount: 0,
        proposalDeadlineAt: "2026-06-29T10:00:00.000Z",
        timeSinceDeadlineMs: 172800000,
        hasProposals: false,
        selectionStatusLabel: "No Proposals Received",
        linkTo: "/admin/issues/cw-zero",
      },
    ],
  },
  readyForOperationalRelease: [
    {
      issueId: "rel-1",
      title: "Community Park Bench Repair",
      selectedProviderId: "prov-1",
      selectedProviderName: "Green Civic Team",
      providerBudgetPaise: 500000,
      operationalSupportPaise: 100000,
      goalReachedAt: "2026-06-30T11:00:00.000Z",
      expectedStartDate: "2026-07-05",
      linkTo: "/admin/provider-releases?tab=ready&issueId=rel-1",
    },
  ],
  executionOversight: {
    statusCounts: {
      upcomingCount: 2,
      rescheduledCount: 1,
      postponedCount: 1,
      ongoingCount: 3,
      delayedCount: 1,
    },
    postponementRequests: [
      {
        issueId: "post-1",
        title: "Road Resurfacing Ward 5",
        providerId: "prov-2",
        providerName: "Metro Fixers",
        referencedScheduledStartAt: "2026-07-02T03:30:00.000Z",
        requestedAt: "2026-07-01T08:30:00.000Z",
        reasonPreview: "Utility pipe relocation delayed access.",
        hasProofDocument: true,
        linkTo: "/admin/provider-releases?tab=awaiting&executionStatus=POSTPONEMENT_REQUESTED&issueId=post-1",
      },
    ],
  },
  completionReviews: [
    {
      issueId: "comp-comm",
      title: "Bus Stop Shelter Roofing",
      fundingType: "COMMUNITY_FUNDING",
      selectedProviderId: "prov-1",
      selectedProviderName: "Green Civic Team",
      completionSubmittedAt: "2026-07-01T08:00:00.000Z",
      proofCount: 2,
      firstProofThumbnailUrl: "https://signed.example.com/proof-1.jpg?sig=ok",
      waitingDurationMs: 7200000,
      linkTo: "/admin/provider-releases?tab=awaiting&completionStatus=PENDING&issueId=comp-comm",
    },
    {
      issueId: "comp-ngo",
      title: "NGO Tree Planting Drive",
      fundingType: "NGO_OWN_FUNDING",
      selectedProviderId: "prov-3",
      selectedProviderName: "EcoTrust NGO",
      completionSubmittedAt: "2026-07-01T07:00:00.000Z",
      proofCount: 1,
      waitingDurationMs: 10800000,
      linkTo: "/admin/issues/comp-ngo",
    },
  ],
  ngoOwnFundedExecution: {
    totalPlannedCount: 1,
    items: [
      {
        issueId: "ngo-planned-1",
        title: "NGO Library Wall Murals",
        providerName: "EcoTrust NGO",
        scheduleNote: "Own-funded project (awaiting NGO execution; no separate scheduling record configured)",
        linkTo: "/admin/issues/ngo-planned-1",
      },
    ],
    lifecycleNote: "NGO own-funded projects bypass community operational-support releases.",
  },
  exceptions: [
    {
      id: "DELAYED:del-1",
      type: "DELAYED_EXECUTION",
      title: "Delayed Storm Drain",
      subtitle: "Execution entered DELAYED status after scheduled start grace window.",
      issueId: "del-1",
      status: "PLANNED",
      executionStatus: "DELAYED",
      linkTo: "/admin/provider-releases?tab=awaiting&executionStatus=DELAYED&issueId=del-1",
    },
  ],
  recentActivity: [
    {
      id: "act-1",
      kind: "ISSUE_REPORTED",
      title: "New Issue Reported",
      description: "\"Eligible Pothole Issue\" submitted.",
      timestamp: "2026-07-01T09:00:00.000Z",
      issueId: "rep-elig",
      linkTo: "/admin/issues/rep-elig",
    },
  ],
};

describe("AdminDashboardPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders KPI links, Fund Release Settings shortcut without embedded split config, in-window separation, closed proposal tabs, completion & exception links", async () => {
    mockedGetAdminDashboard.mockResolvedValueOnce(sampleAdminDashboard);
    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <AdminDashboardPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Operations Control Centre")).toBeInTheDocument();
    });

    // Payout split settings form is NOT embedded; only compact link exists
    expect(screen.getByRole("link", { name: /Fund Release Settings/i })).toHaveAttribute(
      "href",
      "/admin/fund-release-settings"
    );
    expect(screen.queryByText(/Coming Soon/i)).not.toBeInTheDocument();

    // 6 KPI links
    expect(screen.getByRole("link", { name: /Awaiting Verification: 3/i })).toHaveAttribute(
      "href",
      "/admin/issues?status=REPORTED"
    );
    expect(screen.getByRole("link", { name: /Proposal Windows Closed: 2/i })).toHaveAttribute(
      "href",
      "/admin/proposals?windowState=CLOSED_PENDING_SELECTION"
    );
    expect(screen.getByRole("link", { name: /NOC Reviews Pending: 4/i })).toHaveAttribute(
      "href",
      "/admin/noc-management?reviewStatus=PENDING"
    );
    expect(screen.getByRole("link", { name: /Ready for Operational Support Release: 1/i })).toHaveAttribute(
      "href",
      "/admin/provider-releases?tab=ready"
    );
    expect(screen.getByRole("link", { name: /Completion & Postponement Reviews: 3/i })).toHaveAttribute(
      "href",
      "/admin/provider-releases?tab=awaiting"
    );
    expect(screen.getByRole("link", { name: /Delayed & Exceptional Projects: 2/i })).toHaveAttribute(
      "href",
      "/admin/provider-releases?tab=awaiting&executionStatus=DELAYED"
    );

    // Reported issues: eligible vs in-window
    expect(screen.getByText("Eligible Pothole Issue")).toBeInTheDocument();
    expect(screen.getByText("Review Eligible")).toBeInTheDocument();
    expect(screen.getByText("Fresh In-Window Private Leak")).toBeInTheDocument();
    expect(screen.getByText("In Interaction Window")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /View In-Window \(1\)/i })).toHaveAttribute(
      "href",
      "/admin/issues?status=IN_WINDOW"
    );

    // Closed proposals: Awaiting Selection vs No Proposals tab
    expect(screen.getByText("Drainage Desilting Tender")).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: /No Proposals/i }));
    expect(screen.getByText("Remote Footbridge Paint")).toBeInTheDocument();

    // Postponement, completion review (community + NGO), and exception deep links
    expect(screen.getByRole("link", { name: /Review Request/i })).toHaveAttribute(
      "href",
      "/admin/provider-releases?tab=awaiting&executionStatus=POSTPONEMENT_REQUESTED&issueId=post-1"
    );
    expect(screen.getByText("NGO Tree Planting Drive")).toBeInTheDocument();
    expect(screen.getByText("NGO Own-Funded")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Investigate/i })).toHaveAttribute(
      "href",
      "/admin/provider-releases?tab=awaiting&executionStatus=DELAYED&issueId=del-1"
    );
  });
});
