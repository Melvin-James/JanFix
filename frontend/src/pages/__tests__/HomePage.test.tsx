import { useCallback, type ReactNode } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import HomePage from "../HomePage";
import * as issueService from "../../features/issues/services/issueService";
import { useAuthStore } from "../../store/authStore";
import type { Issue } from "../../features/issues/types/issue";

vi.mock("react-leaflet", () => {
  const mockMapInstance = {
    panTo: vi.fn(),
    setView: vi.fn(),
    getZoom: () => 15,
    fitBounds: vi.fn(),
    getSize: () => ({ x: 640, y: 360 }),
    invalidateSize: vi.fn(),
  };

  function MockMarker({
    icon,
  }: {
    icon?: { options?: { html?: HTMLElement | string } };
  }) {
    const setHostRef = useCallback(
      (host: HTMLDivElement | null) => {
        const html = icon?.options?.html;
        if (!host || !(html instanceof HTMLElement)) return;
        if (html.parentNode !== host) {
          host.appendChild(html);
        }
      },
      [icon]
    );

    return <div data-testid="home-mock-marker" ref={setHostRef} />;
  }

  return {
    MapContainer: ({ children }: { children: ReactNode }) => (
      <div data-testid="home-mock-leaflet-map">{children}</div>
    ),
    TileLayer: () => <div data-testid="home-mock-tile-layer" />,
    Marker: MockMarker,
    useMap: () => mockMapInstance,
    useMapEvents: () => mockMapInstance,
  };
});

vi.mock("../../features/issues/services/issueService", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../features/issues/services/issueService")>();
  return {
    ...actual,
    getFeedIssues: vi.fn(),
    getPublicMapIssues: vi.fn(),
    getPublicIssueStats: vi.fn(),
    getCommunityActivities: vi.fn(),
    getActiveIssueCategories: vi.fn(),
    getIssueUpvoteStatus: vi.fn().mockResolvedValue({
      success: true,
      hasUpvoted: false,
      upvoteCount: 2,
    }),
  };
});

const mockedGetFeedIssues = vi.mocked(issueService.getFeedIssues);
const mockedGetPublicMapIssues = vi.mocked(issueService.getPublicMapIssues);
const mockedGetPublicIssueStats = vi.mocked(issueService.getPublicIssueStats);
const mockedGetCommunityActivities = vi.mocked(issueService.getCommunityActivities);

const sampleRecentIssue: Issue = {
  id: "rec-1",
  createdBy: "u-2",
  title: "Sidewalk Repair Near Bus Stand",
  description: "Cracked pavement slabs",
  category: "cat-1",
  categoryName: "Roads",
  images: [],
  visibility: "PUBLIC",
  location: {
    address: "Bus Stand Road",
    locality: "Vyttila",
    city: "Kochi",
    coordinates: { latitude: 9.9679, longitude: 76.3183 },
  },
  status: "VERIFIED",
  createdAt: "2026-06-15T10:00:00.000Z",
};

const sampleActivity: Issue = {
  id: "act-real-1",
  createdBy: "u-3",
  title: "Edappally Canal Plastic Recovery Drive",
  description: "Citizens and volunteers clearing plastic debris along the canal embankment.",
  category: "cat-env",
  categoryName: "Sanitation",
  images: [],
  visibility: "PUBLIC",
  location: {
    address: "Canal Bund Road",
    locality: "Edappally",
    city: "Kochi",
    coordinates: { latitude: 10.0261, longitude: 76.3125 },
  },
  status: "PLANNED",
  isCommunityIssue: true,
  communityParticipantCount: 14,
  executionDetails: {
    expectedStartDate: "2026-07-10",
  },
  createdAt: "2026-06-16T08:00:00.000Z",
};

describe("HomePage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("VITE_GEOAPIFY_API_KEY", "test-geoapify-api-key");
    useAuthStore.setState({
      user: {
        id: "u-1",
        fullName: "Asha Citizen",
        email: "asha@example.com",
        roles: ["USER"],
        activeMode: "USER",
        isVerified: true,
      },
      activeMode: "USER",
      isAuthLoading: false,
    });

    mockedGetFeedIssues.mockResolvedValue({
      success: true,
      issues: [sampleRecentIssue],
      pagination: { page: 1, pageSize: 4, totalItems: 1, totalPages: 1 },
    });

    mockedGetPublicMapIssues.mockResolvedValue({
      success: true,
      issues: [
        {
          id: "map-pub-1",
          title: "Flooded Culvert",
          categoryId: "cat-1",
          categoryName: "Drainage",
          status: "PLANNED",
          location: {
            coordinates: { latitude: 9.96, longitude: 76.28 },
            locality: "Kaloor",
            city: "Kochi",
          },
          isCommunityIssue: false,
          createdAt: "2026-06-14T10:00:00.000Z",
        },
      ],
      summary: {
        total: 12,
        reported: 3,
        verified: 2,
        inProgress: 4,
        resolved: 3,
      },
      totalMatching: 12,
    });

    mockedGetPublicIssueStats.mockResolvedValue({
      publicIssuesReported: 42,
      reportedCount: 10,
      verifiedCount: 8,
      inProgressCount: 15,
      resolvedCount: 9,
      communityActivitiesCount: 6,
      mappableIssuesCount: 40,
    });

    mockedGetCommunityActivities.mockResolvedValue({
      success: true,
      issues: [sampleActivity],
      pagination: { page: 1, pageSize: 10, totalItems: 1, totalPages: 1 },
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("replaces Coming Soon & dummy content with real map preview, live stats, featured community activity, and intact existing sections", async () => {
    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>
    );

    // Existing Hero & How It Works & Navbar remain intact
    expect(screen.getByText("Together, We Can Improve Our City")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Map$/i })).toHaveAttribute("href", "/map");
    expect(screen.getByRole("link", { name: /^Feed$/i })).toHaveAttribute("href", "/feed");

    // Coming Soon & fictional placeholders are completely gone
    expect(screen.queryByText(/Coming Soon/i)).not.toBeInTheDocument();
    expect(screen.queryByText("1,240+")).not.toBeInTheDocument();
    expect(screen.queryByText("5,800")).not.toBeInTheDocument();
    expect(screen.queryByText("88%")).not.toBeInTheDocument();
    expect(screen.queryByText(/Fort Kochi Beach Cleanup Drive/i)).not.toBeInTheDocument();

    // Real map preview renders marker, View Full Map -> /map, and marker click opens preview
    await waitFor(() => {
      expect(screen.getByTestId("home-mock-marker")).toBeInTheDocument();
    });
    expect(screen.getByRole("link", { name: /View Full Map/i })).toHaveAttribute("href", "/map");

    await user.click(
      await screen.findByRole("button", {
        name: /Select issue: Flooded Culvert, status Planned/i,
      })
    );
    const preview = screen.getByRole("article", {
      name: /Selected issue preview: Flooded Culvert/i,
    });
    expect(within(preview).getByRole("link", { name: /View Issue/i })).toHaveAttribute(
      "href",
      "/issues/map-pub-1"
    );

    // Real homepage statistics rendered from API
    const statsSection = screen.getByRole("region", {
      name: /Community civic statistics/i,
    });
    await waitFor(() => {
      expect(within(statsSection).getByText("42")).toBeInTheDocument();
    });
    expect(within(statsSection).getByText("Public Issues Reported")).toBeInTheDocument();
    expect(within(statsSection).getByText("15")).toBeInTheDocument();
    expect(within(statsSection).getByText("Currently In Progress")).toBeInTheDocument();
    expect(within(statsSection).getByText("9")).toBeInTheDocument();
    expect(within(statsSection).getByText("Issues Resolved")).toBeInTheDocument();
    expect(within(statsSection).getByText("6")).toBeInTheDocument();
    expect(within(statsSection).getByText("Community Activities")).toBeInTheDocument();

    // Real Featured Community Activity rendered & links to /issues/:id
    await waitFor(() => {
      expect(
        screen.getByText("Edappally Canal Plastic Recovery Drive")
      ).toBeInTheDocument();
    });
    expect(screen.getByText("14 participants registered")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /View Activity/i })).toHaveAttribute(
      "href",
      "/issues/act-real-1"
    );

    // Existing Recently Reported Issues section still renders real IssueCard
    expect(screen.getByText("Sidewalk Repair Near Bus Stand")).toBeInTheDocument();
  });

  it("hides Featured Community Activity cleanly when no eligible community activity exists", async () => {
    mockedGetCommunityActivities.mockResolvedValueOnce({
      success: true,
      issues: [],
      pagination: { page: 1, pageSize: 10, totalItems: 0, totalPages: 1 },
    });

    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("42")).toBeInTheDocument();
    });

    expect(
      screen.queryByRole("region", { name: /Featured Community Activity/i })
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/Fort Kochi Beach Cleanup Drive/i)).not.toBeInTheDocument();
  });
});
