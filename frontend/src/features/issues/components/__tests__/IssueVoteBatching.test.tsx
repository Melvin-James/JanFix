import { StrictMode, type ReactNode } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import HomePage from "../../../../pages/HomePage";
import IssueFeedPage from "../../pages/IssueFeedPage";
import CommunityActivitiesPage from "../../pages/CommunityActivitiesPage";
import { IssueVoteButton } from "../IssueVoteButton";
import * as issueService from "../../services/issueService";
import { useAuthStore } from "../../../../store/authStore";
import type { Issue } from "../../types/issue";

vi.mock("react-leaflet", () => ({
  MapContainer: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  TileLayer: () => <div />,
  Marker: () => <div />,
  useMap: () => ({ setView: vi.fn(), getZoom: () => 15, invalidateSize: vi.fn() }),
  useMapEvents: () => ({}),
}));

vi.mock("../../services/issueService", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../services/issueService")>();
  return {
    ...actual,
    getFeedIssues: vi.fn(),
    getCommunityActivities: vi.fn(),
    getActiveIssueCategories: vi.fn(),
    getPublicMapIssues: vi.fn().mockResolvedValue({
      success: true,
      issues: [],
      summary: { total: 0, reported: 0, verified: 0, inProgress: 0, resolved: 0 },
      totalMatching: 0,
    }),
    getPublicIssueStats: vi.fn().mockResolvedValue({
      publicIssuesReported: 0,
      reportedCount: 0,
      verifiedCount: 0,
      inProgressCount: 0,
      resolvedCount: 0,
      communityActivitiesCount: 0,
      mappableIssuesCount: 0,
    }),
    addIssueUpvote: vi.fn(),
    removeIssueUpvote: vi.fn(),
    getIssueUpvoteStatus: vi.fn(),
  };
});

const mockedGetFeedIssues = vi.mocked(issueService.getFeedIssues);
const mockedGetCommunityActivities = vi.mocked(
  issueService.getCommunityActivities
);
const mockedGetCategories = vi.mocked(issueService.getActiveIssueCategories);
const mockedAddIssueUpvote = vi.mocked(issueService.addIssueUpvote);
const mockedRemoveIssueUpvote = vi.mocked(issueService.removeIssueUpvote);
const mockedGetIssueUpvoteStatus = vi.mocked(
  issueService.getIssueUpvoteStatus
);

function buildIssue(
  idx: number,
  overrides: Partial<Issue> = {}
): Issue {
  return {
    id: `iss-${idx}`,
    createdBy: "citizen-other",
    reporterName: "Community Reporter",
    title: `Civic Issue #${idx}`,
    description: `Issue description ${idx}`,
    category: "cat-1",
    categoryName: "Roads",
    images: [],
    visibility: "PUBLIC",
    location: {
      address: `Street ${idx}`,
      locality: "Ernakulam",
      city: "Kochi",
      coordinates: { latitude: 9.97, longitude: 76.28 },
    },
    status: "REPORTED",
    createdAt: new Date(Date.now() - 60_000).toISOString(),
    ...overrides,
  };
}

describe("Issue Upvote Batching & Vote Consistency", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      user: {
        id: "user-a",
        fullName: "Asha Citizen",
        email: "asha@example.com",
        roles: ["USER"],
        activeMode: "USER",
        isVerified: true,
      },
      activeMode: "USER",
      isAuthLoading: false,
    });

    mockedGetCategories.mockResolvedValue([
      {
        id: "cat-1",
        name: "Roads",
        description: "Roads",
        isActive: true,
        createdAt: "2026-01-01",
        updatedAt: "2026-01-01",
      },
    ]);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("renders 12 feed cards with supplied vote state and makes zero individual upvote GET requests (including across pagination and StrictMode)", async () => {
    const user = userEvent.setup();
    const page1Issues = Array.from({ length: 12 }, (_, idx) =>
      buildIssue(idx + 1, {
        upvoteCount: idx * 2,
        hasUpvoted: idx % 3 === 0,
      })
    );
    const page2Issues = [
      buildIssue(13, { upvoteCount: 9, hasUpvoted: true }),
      buildIssue(14, { upvoteCount: 0, hasUpvoted: false }),
    ];

    mockedGetFeedIssues.mockImplementation(async (params) => {
      if (params?.page === 2) {
        return {
          success: true,
          issues: page2Issues,
          pagination: { page: 2, pageSize: 12, totalItems: 14, totalPages: 2 },
        };
      }
      return {
        success: true,
        issues: page1Issues,
        pagination: { page: 1, pageSize: 12, totalItems: 14, totalPages: 2 },
      };
    });

    render(
      <StrictMode>
        <MemoryRouter initialEntries={["/feed"]}>
          <IssueFeedPage />
        </MemoryRouter>
      </StrictMode>
    );

    await waitFor(() => {
      expect(screen.getByText("Civic Issue #1")).toBeInTheDocument();
    });
    expect(screen.getByText("Civic Issue #12")).toBeInTheDocument();

    // Verify supplied vote counts & active states rendered on cards
    const firstCard = screen.getByRole("button", {
      name: /^View details for Civic Issue #1$/i,
    });
    const firstCardVoteBtn = within(firstCard).getByRole("button", {
      name: /Remove your upvote\. Current count: 0/i,
    });
    expect(firstCardVoteBtn).toHaveAttribute("aria-pressed", "true");

    const secondCard = screen.getByRole("button", {
      name: /^View details for Civic Issue #2$/i,
    });
    const secondCardVoteBtn = within(secondCard).getByRole("button", {
      name: /Upvote this civic issue\. Current count: 2/i,
    });
    expect(secondCardVoteBtn).toHaveAttribute("aria-pressed", "false");

    // Critical assertion: zero per-card GET /issues/:id/upvote calls
    expect(mockedGetIssueUpvoteStatus).not.toHaveBeenCalled();

    // Allow IssueFeedPage's initial 400ms mount search-debounce timer to settle before paginating
    await new Promise((resolve) => setTimeout(resolve, 450));

    // Paginating to page 2 loads updated counts without per-card GET requests
    await user.click(screen.getByRole("button", { name: /Next/i }));
    await waitFor(() => {
      expect(screen.getByText("Civic Issue #13")).toBeInTheDocument();
    });

    const page2Card13 = screen.getByRole("button", {
      name: /^View details for Civic Issue #13$/i,
    });
    expect(
      within(page2Card13).getByRole("button", {
        name: /Current count: 9/i,
      })
    ).toHaveAttribute("aria-pressed", "true");
    expect(mockedGetIssueUpvoteStatus).not.toHaveBeenCalled();
  });

  it("renders Homepage Recently Reported Issues with supplied vote counts and zero individual upvote GET requests", async () => {
    vi.stubEnv("VITE_GEOAPIFY_API_KEY", "test-geoapify-api-key");
    mockedGetCommunityActivities.mockResolvedValue({
      success: true,
      issues: [],
      pagination: { page: 1, pageSize: 10, totalItems: 0, totalPages: 1 },
    });
    mockedGetFeedIssues.mockResolvedValue({
      success: true,
      issues: [
        buildIssue(501, {
          title: "Homepage Enriched Issue",
          upvoteCount: 14,
          hasUpvoted: true,
        }),
      ],
      pagination: { page: 1, pageSize: 4, totalItems: 1, totalPages: 1 },
    });

    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>
    );

    const card = await screen.findByRole("button", {
      name: /^View details for Homepage Enriched Issue$/i,
    });
    expect(
      within(card).getByRole("button", { name: /Current count: 14/i })
    ).toHaveAttribute("aria-pressed", "true");
    expect(mockedGetIssueUpvoteStatus).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
  });

  it("renders community activities with supplied vote counts and zero individual upvote GET requests", async () => {
    const activities = [
      buildIssue(101, {
        title: "Canal Cleanup Drive",
        isCommunityIssue: true,
        status: "PLANNED",
        upvoteCount: 7,
        hasUpvoted: true,
      }),
      buildIssue(102, {
        title: "Park Tree Planting",
        isCommunityIssue: true,
        status: "FUNDRAISING",
        upvoteCount: 3,
        hasUpvoted: false,
      }),
    ];

    mockedGetCommunityActivities.mockResolvedValue({
      success: true,
      issues: activities,
      pagination: { page: 1, pageSize: 12, totalItems: 2, totalPages: 1 },
    });

    render(
      <MemoryRouter initialEntries={["/community-activities"]}>
        <CommunityActivitiesPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Canal Cleanup Drive")).toBeInTheDocument();
    });

    const driveCard = screen.getByRole("button", {
      name: /View details for Canal Cleanup Drive/i,
    });
    expect(
      within(driveCard).getByRole("button", { name: /Current count: 7/i })
    ).toHaveAttribute("aria-pressed", "true");

    const treeCard = screen.getByRole("button", {
      name: /View details for Park Tree Planting/i,
    });
    expect(
      within(treeCard).getByRole("button", { name: /Current count: 3/i })
    ).toHaveAttribute("aria-pressed", "false");

    expect(mockedGetIssueUpvoteStatus).not.toHaveBeenCalled();
  });

  it("falls back to GET /issues/:id/upvote when vote fields are absent", async () => {
    mockedGetIssueUpvoteStatus.mockResolvedValueOnce({
      success: true,
      hasUpvoted: true,
      upvoteCount: 11,
    });

    const fallbackIssue = buildIssue(200); // no upvoteCount / hasUpvoted fields

    render(<IssueVoteButton issue={fallbackIssue} />);

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Current count: 11/i })
      ).toHaveAttribute("aria-pressed", "true");
    });
    expect(mockedGetIssueUpvoteStatus).toHaveBeenCalledTimes(1);
    expect(mockedGetIssueUpvoteStatus).toHaveBeenCalledWith(
      "iss-200",
      expect.any(AbortSignal)
    );
  });

  it("handles vote, unvote, and optimistic rollback on failure consistently without initial GETs", async () => {
    const user = userEvent.setup();
    const onVoteChange = vi.fn();

    mockedAddIssueUpvote.mockResolvedValueOnce({
      success: true,
      hasUpvoted: true,
      upvoteCount: 6,
    });
    mockedRemoveIssueUpvote.mockResolvedValueOnce({
      success: true,
      hasUpvoted: false,
      upvoteCount: 5,
    });

    const issue = buildIssue(300, { upvoteCount: 5, hasUpvoted: false });
    render(<IssueVoteButton issue={issue} onVoteChange={onVoteChange} />);

    expect(mockedGetIssueUpvoteStatus).not.toHaveBeenCalled();
    const btn = screen.getByRole("button", { name: /Current count: 5/i });
    expect(btn).toHaveAttribute("aria-pressed", "false");

    // 1. Add upvote
    await user.click(btn);
    expect(mockedAddIssueUpvote).toHaveBeenCalledWith("iss-300");
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Current count: 6/i })
      ).toHaveAttribute("aria-pressed", "true");
    });
    expect(onVoteChange).toHaveBeenLastCalledWith(true, 6);

    // 2. Remove upvote
    await user.click(
      screen.getByRole("button", { name: /Current count: 6/i })
    );
    expect(mockedRemoveIssueUpvote).toHaveBeenCalledWith("iss-300");
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Current count: 5/i })
      ).toHaveAttribute("aria-pressed", "false");
    });
    expect(onVoteChange).toHaveBeenLastCalledWith(false, 5);

    // 3. Mutation failure restores pre-click state and shows error alert
    mockedAddIssueUpvote.mockRejectedValueOnce({
      response: { data: { message: "Temporary upvote error" } },
    });

    await user.click(
      screen.getByRole("button", { name: /Current count: 5/i })
    );

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Temporary upvote error"
      );
    });
    expect(
      screen.getByRole("button", { name: /Current count: 5/i })
    ).toHaveAttribute("aria-pressed", "false");
    expect(mockedGetIssueUpvoteStatus).not.toHaveBeenCalled();
  });

  it("does not leak stale hasUpvoted state when the authenticated user changes or logs out", async () => {
    const issueForUserA = buildIssue(400, {
      upvoteCount: 8,
      hasUpvoted: true,
    });

    mockedGetIssueUpvoteStatus.mockResolvedValueOnce({
      success: true,
      hasUpvoted: false,
      upvoteCount: 8,
    });

    const { rerender } = render(<IssueVoteButton issue={issueForUserA} />);

    // Initially renders User A's vote state without calling GET
    expect(
      screen.getByRole("button", { name: /Current count: 8/i })
    ).toHaveAttribute("aria-pressed", "true");
    expect(mockedGetIssueUpvoteStatus).not.toHaveBeenCalled();

    // User switches in store from user-a to user-b while stale issue object is still mounted
    useAuthStore.setState({
      user: {
        id: "user-b",
        fullName: "Ravi Citizen",
        email: "ravi@example.com",
        roles: ["USER"],
        activeMode: "USER",
        isVerified: true,
      },
      activeMode: "USER",
    });

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Current count: 8/i })
      ).toHaveAttribute("aria-pressed", "false");
    });
    expect(mockedGetIssueUpvoteStatus).toHaveBeenCalledWith(
      "iss-400",
      expect.any(AbortSignal)
    );

    // If parent refetches fresh list data for User B, it updates immediately with zero additional GETs
    const freshIssueForUserB = buildIssue(400, {
      upvoteCount: 9,
      hasUpvoted: true,
    });
    rerender(<IssueVoteButton issue={freshIssueForUserB} />);
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Current count: 9/i })
      ).toHaveAttribute("aria-pressed", "true");
    });
    expect(mockedGetIssueUpvoteStatus).toHaveBeenCalledTimes(1);

    // Logging out immediately clears hasUpvoted without firing an unauthenticated GET
    useAuthStore.setState({ user: null });
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Current count: 9/i })
      ).toHaveAttribute("aria-pressed", "false");
    });
    expect(mockedGetIssueUpvoteStatus).toHaveBeenCalledTimes(1);
  });
});
