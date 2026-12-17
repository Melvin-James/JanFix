import { useCallback, type ReactNode } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import IssueMapPage from "../IssueMapPage";
import * as issueService from "../../services/issueService";
import type { PublicMapIssue, PublicMapIssuesResponse } from "../../types/issue";
import { useAuthStore } from "../../../../store/authStore";

// Mock only react-leaflet wrappers so real marker/chip/filter/preview logic runs
vi.mock("react-leaflet", () => {
  const mockMapInstance = {
    panTo: vi.fn(),
    setView: vi.fn(),
    getZoom: () => 15,
    fitBounds: vi.fn(),
    getSize: () => ({ x: 800, y: 600 }),
    invalidateSize: vi.fn(),
  };

  let latestClickHandler: (() => void) | undefined;

  function MockMarker({
    icon,
    title,
  }: {
    icon?: { options?: { html?: HTMLElement | string } };
    title?: string;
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

    return (
      <div
        data-testid="mock-leaflet-marker"
        data-title={title}
        ref={setHostRef}
      />
    );
  }

  return {
    MapContainer: ({ children }: { children: ReactNode }) => (
      <div
        data-testid="mock-leaflet-map"
        onClick={() => latestClickHandler?.()}
      >
        {children}
      </div>
    ),
    TileLayer: () => <div data-testid="mock-tile-layer" />,
    Marker: MockMarker,
    useMap: () => mockMapInstance,
    useMapEvents: (handlers: { click?: () => void }) => {
      latestClickHandler = handlers.click;
      return mockMapInstance;
    },
  };
});

vi.mock("../../services/issueService", () => ({
  getPublicMapIssues: vi.fn(),
  getActiveIssueCategories: vi.fn(),
}));

const mockedGetPublicMapIssues = vi.mocked(issueService.getPublicMapIssues);
const mockedGetCategories = vi.mocked(issueService.getActiveIssueCategories);

const sampleIssues: PublicMapIssue[] = [
  {
    id: "pub-rep-1",
    title: "Broken Water Pipe Near Ferry",
    categoryId: "cat-water",
    categoryName: "Water Supply",
    status: "REPORTED",
    location: {
      coordinates: { latitude: 9.9658, longitude: 76.2421 },
      locality: "Fort Kochi",
      city: "Kochi",
    },
    isCommunityIssue: false,
    createdAt: "2026-06-10T09:00:00.000Z",
  },
  {
    id: "pub-prog-2",
    title: "Canal Desilting Initiative",
    categoryId: "cat-drainage",
    categoryName: "Drainage",
    status: "FUNDRAISING",
    location: {
      coordinates: { latitude: 9.972, longitude: 76.285 },
      locality: "Ernakulam South",
      city: "Kochi",
    },
    isCommunityIssue: true,
    createdAt: "2026-06-12T10:00:00.000Z",
  },
  {
    id: "pub-res-3",
    title: "Solar Streetlight Restored",
    categoryId: "cat-light",
    categoryName: "Lighting",
    status: "RESOLVED",
    location: {
      coordinates: { latitude: 9.9587, longitude: 76.2981 },
      locality: "Panampilly Nagar",
      city: "Kochi",
    },
    isCommunityIssue: false,
    createdAt: "2026-06-01T10:00:00.000Z",
  },
  // Defensive edge cases: invalid coordinates & REJECTED must never render markers
  {
    id: "invalid-zero",
    title: "Zero Coords Issue",
    categoryId: "cat-water",
    categoryName: "Water Supply",
    status: "VERIFIED",
    location: {
      coordinates: { latitude: 0, longitude: 0 },
      locality: "Nowhere",
    },
  },
  {
    id: "rejected-should-hide",
    title: "Rejected Hidden Issue",
    categoryId: "cat-water",
    categoryName: "Water Supply",
    status: "REJECTED",
    location: {
      coordinates: { latitude: 9.99, longitude: 76.3 },
      locality: "Kaloor",
    },
  },
];

const fullResponse: PublicMapIssuesResponse = {
  success: true,
  issues: sampleIssues,
  summary: {
    total: 3,
    reported: 1,
    verified: 0,
    inProgress: 1,
    resolved: 1,
  },
  totalMatching: 3,
};

describe("IssueMapPage", () => {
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
    mockedGetCategories.mockResolvedValue([
      { id: "cat-water", name: "Water Supply", description: "Water", isActive: true, createdAt: "2026-01-01", updatedAt: "2026-01-01" },
      { id: "cat-drainage", name: "Drainage", description: "Drainage", isActive: true, createdAt: "2026-01-01", updatedAt: "2026-01-01" },
      { id: "cat-light", name: "Lighting", description: "Lighting", isActive: true, createdAt: "2026-01-01", updatedAt: "2026-01-01" },
    ]);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("loads public map data, renders summary cards, excludes invalid/rejected markers, and allows selecting/closing issue preview", async () => {
    mockedGetPublicMapIssues.mockResolvedValue(fullResponse);
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={["/map"]}>
        <IssueMapPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Explore Your Neighbourhood")).toBeInTheDocument();
      expect(screen.getByText("Broken Water Pipe Near Ferry")).toBeInTheDocument();
    });

    // Summary cards reflect actual backend summary counts
    expect(screen.getByLabelText("Total Public Issues: 3")).toBeInTheDocument();
    expect(screen.getByLabelText("Reported issues: 1")).toBeInTheDocument();
    expect(screen.getByLabelText("Issues In Progress: 1")).toBeInTheDocument();
    expect(screen.getByLabelText("Resolved issues: 1")).toBeInTheDocument();

    // Invalid (0,0) and REJECTED issues must NOT produce markers or list items
    expect(screen.getAllByTestId("mock-leaflet-marker")).toHaveLength(3);
    expect(screen.queryByText("Zero Coords Issue")).not.toBeInTheDocument();
    expect(screen.queryByText("Rejected Hidden Issue")).not.toBeInTheDocument();

    // Navbar highlights Map and retains other navigation links
    const navMapLinks = screen.getAllByRole("link", { name: /^Map$/i });
    expect(navMapLinks[0]).toHaveAttribute("href", "/map");
    expect(navMapLinks[0]?.className).toContain("text-blue-600");
    expect(screen.getByRole("link", { name: /^Feed$/i })).toHaveAttribute("href", "/feed");

    // Clicking marker opens preview card with permitted fields & View Issue route
    const markerButton = screen.getByRole("button", {
      name: /Select issue: Canal Desilting Initiative, status Fundraising/i,
    });
    await user.click(markerButton);

    const preview = screen.getByRole("article", {
      name: /Selected issue preview: Canal Desilting Initiative/i,
    });
    expect(within(preview).getByText("Canal Desilting Initiative")).toBeInTheDocument();
    expect(within(preview).getByText("Drainage")).toBeInTheDocument();
    expect(within(preview).getByText("Fundraising")).toBeInTheDocument();
    expect(within(preview).getByText("Ernakulam South, Kochi")).toBeInTheDocument();
    expect(within(preview).getByRole("link", { name: /View Issue/i })).toHaveAttribute(
      "href",
      "/issues/pub-prog-2"
    );

    // Selecting another marker replaces preview
    await user.click(
      screen.getByRole("button", {
        name: /Select issue: Broken Water Pipe Near Ferry, status Reported/i,
      })
    );
    expect(
      screen.getByRole("article", {
        name: /Selected issue preview: Broken Water Pipe Near Ferry/i,
      })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("article", {
        name: /Selected issue preview: Canal Desilting Initiative/i,
      })
    ).not.toBeInTheDocument();

    // Closing preview clears selection
    await user.click(screen.getByRole("button", { name: /Close issue preview/i }));
    expect(
      screen.queryByRole("article", { name: /Selected issue preview:/i })
    ).not.toBeInTheDocument();
  });

  it("filters markers and issue list by status, category, and search, and supports reset", async () => {
    mockedGetPublicMapIssues.mockImplementation(async (params) => {
      if (params?.statusGroup === "IN_PROGRESS") {
        return {
          success: true,
          issues: [sampleIssues[1]!],
          summary: fullResponse.summary,
          totalMatching: 1,
        };
      }
      return fullResponse;
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/map"]}>
        <IssueMapPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getAllByTestId("mock-leaflet-marker")).toHaveLength(3);
    });

    // Click In Progress status filter pill
    const filterGroup = screen.getByRole("group", { name: /Filter by issue status/i });
    await user.click(within(filterGroup).getByRole("button", { name: "In Progress" }));

    await waitFor(() => {
      expect(screen.getAllByTestId("mock-leaflet-marker")).toHaveLength(1);
    });
    expect(screen.getByText("Showing 1 mapped issue")).toBeInTheDocument();
    expect(screen.getByText("Canal Desilting Initiative")).toBeInTheDocument();

    // Reset filters restores all markers
    await user.click(screen.getByRole("button", { name: /Clear Filters/i }));
    await waitFor(() => {
      expect(screen.getAllByTestId("mock-leaflet-marker")).toHaveLength(3);
    });

    // Local search filter hides non-matching markers and shows empty filter state when none match
    const searchInput = screen.getByPlaceholderText(/Search public issues/i);
    await user.type(searchInput, "NonExistentQueryXYZ");
    expect(screen.queryByTestId("mock-leaflet-marker")).not.toBeInTheDocument();
    expect(screen.getByText(/No issues match your selected filters/i)).toBeInTheDocument();
  });

  it("handles error with retry and renders fallback issue list when Geoapify API key is missing", async () => {
    mockedGetPublicMapIssues.mockRejectedValueOnce(new Error("Network error"));
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={["/map"]}>
        <IssueMapPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Unable to load neighbourhood map issues/i)).toBeInTheDocument();
    });

    mockedGetPublicMapIssues.mockResolvedValueOnce(fullResponse);
    await user.click(screen.getByRole("button", { name: /Retry/i }));

    await waitFor(() => {
      expect(screen.getByText("Broken Water Pipe Near Ferry")).toBeInTheDocument();
    });

    // Missing API key keeps public issue list accessible
    vi.stubEnv("VITE_GEOAPIFY_API_KEY", "");
    mockedGetPublicMapIssues.mockResolvedValueOnce(fullResponse);
    const { unmount } = render(
      <MemoryRouter initialEntries={["/map"]}>
        <IssueMapPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Interactive Map Unavailable/i)).toBeInTheDocument();
    });
    expect(screen.getAllByText("Broken Water Pipe Near Ferry").length).toBeGreaterThanOrEqual(1);
    unmount();
  });
});
