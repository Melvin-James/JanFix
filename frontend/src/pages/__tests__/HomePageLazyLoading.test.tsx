import { StrictMode, useCallback, type ReactNode } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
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

vi.mock("../../features/issues/components/ReportIssueModal", () => ({
  ReportIssueModal: ({
    isOpen,
    onClose,
    onSuccess,
  }: {
    isOpen: boolean;
    onClose: () => void;
    onSuccess?: (issue: Issue) => void;
  }) => {
    if (!isOpen) return null;
    return (
      <div data-testid="mock-report-issue-modal">
        <button
          type="button"
          onClick={() => {
            onSuccess?.({
              id: "new-issue-1",
              createdBy: "u-1",
              title: "Newly Reported Streetlight Outage",
              description: "Dark intersection near school",
              category: "cat-1",
              categoryName: "Lighting",
              images: [],
              visibility: "PUBLIC",
              location: {
                address: "School Road",
                locality: "Edappally",
                city: "Kochi",
                coordinates: { latitude: 10.02, longitude: 76.31 },
              },
              status: "REPORTED",
              createdAt: "2026-06-20T10:00:00.000Z",
            });
            onClose();
          }}
        >
          Submit Mock Issue
        </button>
      </div>
    );
  },
}));

vi.mock(
  "../../features/issues/services/issueService",
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import("../../features/issues/services/issueService")
      >();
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
  }
);

const mockedGetFeedIssues = vi.mocked(issueService.getFeedIssues);
const mockedGetPublicMapIssues = vi.mocked(issueService.getPublicMapIssues);
const mockedGetPublicIssueStats = vi.mocked(issueService.getPublicIssueStats);
const mockedGetCommunityActivities = vi.mocked(
  issueService.getCommunityActivities
);

interface ObservedRecord {
  callback: IntersectionObserverCallback;
  options?: IntersectionObserverInit;
  targets: Set<Element>;
  disconnected: boolean;
  disconnectSpy: ReturnType<typeof vi.fn<() => void>>;
}

function installMockIntersectionObserver() {
  const records: ObservedRecord[] = [];

  class MockIntersectionObserver implements IntersectionObserver {
    readonly root: Element | Document | null = null;
    readonly rootMargin: string;
    readonly scrollMargin: string = "0px";
    readonly thresholds: ReadonlyArray<number>;
    private record: ObservedRecord;

    constructor(
      callback: IntersectionObserverCallback,
      options?: IntersectionObserverInit
    ) {
      this.rootMargin = options?.rootMargin ?? "0px";
      const t = options?.threshold ?? 0;
      this.thresholds = Array.isArray(t) ? t : [t];

      const targets = new Set<Element>();
      const record: ObservedRecord = {
        callback,
        options,
        targets,
        disconnected: false,
        disconnectSpy: vi.fn<() => void>(),
      };
      this.record = record;
      records.push(record);
    }

    observe(target: Element): void {
      this.record.targets.add(target);
    }

    unobserve(target: Element): void {
      this.record.targets.delete(target);
    }

    disconnect(): void {
      this.record.disconnected = true;
      this.record.targets.clear();
      this.record.disconnectSpy();
    }

    takeRecords(): IntersectionObserverEntry[] {
      return [];
    }
  }

  globalThis.IntersectionObserver =
    MockIntersectionObserver as unknown as typeof IntersectionObserver;

  const triggerElement = (element: Element, isIntersecting: boolean) => {
    act(() => {
      for (const rec of records) {
        if (rec.disconnected || !rec.targets.has(element)) continue;
        const entry = {
          target: element,
          isIntersecting,
          intersectionRatio: isIntersecting ? 1 : 0,
          boundingClientRect: element.getBoundingClientRect(),
          intersectionRect: element.getBoundingClientRect(),
          rootBounds: null,
          time: Date.now(),
        } as IntersectionObserverEntry;
        rec.callback([entry], {} as IntersectionObserver);
      }
    });
  };

  return { records, triggerElement };
}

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
  description:
    "Citizens and volunteers clearing plastic debris along the canal embankment.",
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

describe("HomePage lazy loading", () => {
  const originalIO = globalThis.IntersectionObserver;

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
    if (originalIO) {
      globalThis.IntersectionObserver = originalIO;
    } else {
      delete (globalThis as { IntersectionObserver?: unknown })
        .IntersectionObserver;
    }
    vi.unstubAllEnvs();
  });

  function renderHome(strict = false) {
    const content = (
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>
    );
    return render(strict ? <StrictMode>{content}</StrictMode> : content);
  }

  function getHomepageSectionElements() {
    const recentSection = screen.getByRole("region", {
      name: /Recently Reported Issues/i,
    });
    const mapSection = screen.getByRole("region", {
      name: /Explore Your Neighbourhood map preview/i,
    });
    const statsSection = screen.getByRole("region", {
      name: /Community civic statistics/i,
    });
    const activitySection = screen.getByLabelText(
      /Loading featured community activity/i
    );
    return { recentSection, mapSection, statsSection, activitySection };
  }

  it("defers all four API calls and Leaflet map mounting until each section approaches the viewport, and avoids duplicate fetches on re-intersection", async () => {
    const io = installMockIntersectionObserver();
    renderHome();

    // Hero & static content render immediately
    expect(
      screen.getByText("Together, We Can Improve Our City")
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /How It Works/i })
    ).toBeInTheDocument();

    // None of the 4 deferred endpoints fire initially
    expect(mockedGetFeedIssues).not.toHaveBeenCalled();
    expect(mockedGetPublicMapIssues).not.toHaveBeenCalled();
    expect(mockedGetPublicIssueStats).not.toHaveBeenCalled();
    expect(mockedGetCommunityActivities).not.toHaveBeenCalled();

    // Skeletons/placeholders render and Leaflet map is NOT mounted
    expect(
      screen.getByLabelText("Loading recent community issues")
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText("Neighbourhood map preview placeholder")
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText("Loading community statistics")
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText("Loading featured community activity")
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId("home-mock-leaflet-map")
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("home-mock-tile-layer")
    ).not.toBeInTheDocument();

    // All observers use the configured 250px preload margin
    expect(io.records.length).toBeGreaterThanOrEqual(4);
    for (const rec of io.records) {
      expect(rec.options?.rootMargin).toBe("250px 0px");
      expect(rec.options?.threshold).toBe(0);
    }

    const { recentSection, mapSection, statsSection, activitySection } =
      getHomepageSectionElements();

    // 1. Trigger Recently Reported Issues
    io.triggerElement(recentSection, true);
    expect(mockedGetFeedIssues).toHaveBeenCalledTimes(1);
    expect(mockedGetPublicMapIssues).not.toHaveBeenCalled();
    expect(mockedGetPublicIssueStats).not.toHaveBeenCalled();
    expect(mockedGetCommunityActivities).not.toHaveBeenCalled();
    expect(
      screen.queryByTestId("home-mock-leaflet-map")
    ).not.toBeInTheDocument();

    expect(
      await screen.findByText("Sidewalk Repair Near Bus Stand")
    ).toBeInTheDocument();

    // Scroll away & back must not refetch
    io.triggerElement(recentSection, false);
    io.triggerElement(recentSection, true);
    expect(mockedGetFeedIssues).toHaveBeenCalledTimes(1);

    // 2. Trigger Neighbourhood Map Preview -> mounts Leaflet map & fetches map issues
    io.triggerElement(mapSection, true);
    expect(mockedGetPublicMapIssues).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("home-mock-leaflet-map")).toBeInTheDocument();
    expect(screen.getByTestId("home-mock-tile-layer")).toBeInTheDocument();
    expect(
      await screen.findByTestId("home-mock-marker")
    ).toBeInTheDocument();
    expect(mockedGetPublicIssueStats).not.toHaveBeenCalled();
    expect(mockedGetCommunityActivities).not.toHaveBeenCalled();

    io.triggerElement(mapSection, false);
    io.triggerElement(mapSection, true);
    expect(mockedGetPublicMapIssues).toHaveBeenCalledTimes(1);

    // 3. Trigger Public Statistics
    io.triggerElement(statsSection, true);
    expect(mockedGetPublicIssueStats).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(within(statsSection).getByText("42")).toBeInTheDocument();
    });
    expect(mockedGetCommunityActivities).not.toHaveBeenCalled();

    io.triggerElement(statsSection, false);
    io.triggerElement(statsSection, true);
    expect(mockedGetPublicIssueStats).toHaveBeenCalledTimes(1);

    // 4. Trigger Featured Community Activity
    io.triggerElement(activitySection, true);
    expect(mockedGetCommunityActivities).toHaveBeenCalledTimes(1);
    expect(
      await screen.findByText("Edappally Canal Plastic Recovery Drive")
    ).toBeInTheDocument();

    io.triggerElement(activitySection, false);
    io.triggerElement(activitySection, true);
    expect(mockedGetCommunityActivities).toHaveBeenCalledTimes(1);
  });

  it("does not trigger duplicate API requests inside React StrictMode", async () => {
    const io = installMockIntersectionObserver();
    renderHome(true);

    expect(mockedGetFeedIssues).not.toHaveBeenCalled();
    expect(mockedGetPublicMapIssues).not.toHaveBeenCalled();
    expect(mockedGetPublicIssueStats).not.toHaveBeenCalled();
    expect(mockedGetCommunityActivities).not.toHaveBeenCalled();

    const { recentSection, mapSection, statsSection, activitySection } =
      getHomepageSectionElements();

    io.triggerElement(recentSection, true);
    io.triggerElement(mapSection, true);
    io.triggerElement(statsSection, true);
    io.triggerElement(activitySection, true);

    await screen.findByText("Sidewalk Repair Near Bus Stand");
    await screen.findByTestId("home-mock-marker");
    await waitFor(() => {
      expect(within(statsSection).getByText("42")).toBeInTheDocument();
    });
    await screen.findByText("Edappally Canal Plastic Recovery Drive");

    expect(mockedGetFeedIssues).toHaveBeenCalledTimes(1);
    expect(mockedGetPublicMapIssues).toHaveBeenCalledTimes(1);
    expect(mockedGetPublicIssueStats).toHaveBeenCalledTimes(1);
    expect(mockedGetCommunityActivities).toHaveBeenCalledTimes(1);
  });

  it("supports explicit user retry when any deferred section fails to load", async () => {
    const user = userEvent.setup();
    const io = installMockIntersectionObserver();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    mockedGetFeedIssues.mockRejectedValueOnce(new Error("Feed unavailable"));
    mockedGetPublicMapIssues.mockRejectedValueOnce(
      new Error("Map unavailable")
    );
    mockedGetPublicIssueStats.mockRejectedValueOnce(
      new Error("Stats unavailable")
    );
    mockedGetCommunityActivities.mockRejectedValueOnce(
      new Error("Activity unavailable")
    );

    renderHome();
    const { recentSection, mapSection, statsSection, activitySection } =
      getHomepageSectionElements();

    io.triggerElement(recentSection, true);
    io.triggerElement(mapSection, true);
    io.triggerElement(statsSection, true);
    io.triggerElement(activitySection, true);

    // Wait for all 4 error states with Retry buttons
    expect(
      await within(recentSection).findByText(
        "Failed to load recent community issues."
      )
    ).toBeInTheDocument();
    expect(
      await within(mapSection).findByText(
        "Neighbourhood map preview is temporarily unavailable."
      )
    ).toBeInTheDocument();
    expect(
      await within(statsSection).findByText(
        "Live public civic statistics are currently unavailable."
      )
    ).toBeInTheDocument();
    expect(
      await screen.findByText(
        "Unable to load featured community activity right now."
      )
    ).toBeInTheDocument();

    // No automatic retry loops occurred
    expect(mockedGetFeedIssues).toHaveBeenCalledTimes(1);
    expect(mockedGetPublicMapIssues).toHaveBeenCalledTimes(1);
    expect(mockedGetPublicIssueStats).toHaveBeenCalledTimes(1);
    expect(mockedGetCommunityActivities).toHaveBeenCalledTimes(1);

    // Retry each failed section explicitly
    await user.click(
      within(recentSection).getByRole("button", { name: /Retry/i })
    );
    await user.click(within(mapSection).getByRole("button", { name: /Retry/i }));
    await user.click(
      within(statsSection).getByRole("button", { name: /Retry/i })
    );
    const activityErrorSection = screen.getByRole("region", {
      name: /Featured community activity error/i,
    });
    await user.click(
      within(activityErrorSection).getByRole("button", { name: /Retry/i })
    );

    expect(
      await screen.findByText("Sidewalk Repair Near Bus Stand")
    ).toBeInTheDocument();
    expect(
      await screen.findByTestId("home-mock-marker")
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(within(statsSection).getByText("42")).toBeInTheDocument();
    });
    expect(
      await screen.findByText("Edappally Canal Plastic Recovery Drive")
    ).toBeInTheDocument();

    expect(mockedGetFeedIssues).toHaveBeenCalledTimes(2);
    expect(mockedGetPublicMapIssues).toHaveBeenCalledTimes(2);
    expect(mockedGetPublicIssueStats).toHaveBeenCalledTimes(2);
    expect(mockedGetCommunityActivities).toHaveBeenCalledTimes(2);

    errorSpy.mockRestore();
  });

  it("defers requests when an issue is submitted before scrolling, then fetches fresh data on first intersection (Scenario 1)", async () => {
    const user = userEvent.setup();
    const io = installMockIntersectionObserver();
    renderHome();

    // Submit issue before scrolling down to any deferred section
    await user.click(screen.getByRole("button", { name: /Report an Issue/i }));
    await user.click(
      screen.getByRole("button", { name: /Submit Mock Issue/i })
    );

    // Still 0 requests while unloaded
    expect(mockedGetFeedIssues).not.toHaveBeenCalled();
    expect(mockedGetPublicMapIssues).not.toHaveBeenCalled();
    expect(mockedGetPublicIssueStats).not.toHaveBeenCalled();
    expect(mockedGetCommunityActivities).not.toHaveBeenCalled();

    // Subsequent API responses include updated fresh data after submission
    mockedGetFeedIssues.mockResolvedValueOnce({
      success: true,
      issues: [
        {
          ...sampleRecentIssue,
          id: "new-issue-1",
          title: "Newly Reported Streetlight Outage",
        },
      ],
      pagination: { page: 1, pageSize: 4, totalItems: 2, totalPages: 1 },
    });
    mockedGetPublicIssueStats.mockResolvedValueOnce({
      publicIssuesReported: 43,
      reportedCount: 11,
      verifiedCount: 8,
      inProgressCount: 15,
      resolvedCount: 9,
      communityActivitiesCount: 6,
      mappableIssuesCount: 41,
    });

    const { recentSection, mapSection, statsSection } =
      getHomepageSectionElements();

    io.triggerElement(recentSection, true);
    io.triggerElement(mapSection, true);
    io.triggerElement(statsSection, true);

    expect(
      await within(recentSection).findByText(
        "Newly Reported Streetlight Outage"
      )
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(within(statsSection).getByText("43")).toBeInTheDocument();
    });
    expect(mockedGetFeedIssues).toHaveBeenCalledTimes(1);
    expect(mockedGetPublicMapIssues).toHaveBeenCalledTimes(1);
    expect(mockedGetPublicIssueStats).toHaveBeenCalledTimes(1);
  });

  it("refreshes affected already-loaded sections after issue submission without unnecessarily refetching featured activity (Scenario 2)", async () => {
    const user = userEvent.setup();
    const io = installMockIntersectionObserver();
    renderHome();

    const { recentSection, mapSection, statsSection, activitySection } =
      getHomepageSectionElements();

    io.triggerElement(recentSection, true);
    io.triggerElement(mapSection, true);
    io.triggerElement(statsSection, true);
    io.triggerElement(activitySection, true);

    await screen.findByText("Sidewalk Repair Near Bus Stand");
    await screen.findByTestId("home-mock-marker");
    await waitFor(() => {
      expect(within(statsSection).getByText("42")).toBeInTheDocument();
    });
    await screen.findByText("Edappally Canal Plastic Recovery Drive");

    mockedGetPublicIssueStats.mockResolvedValueOnce({
      publicIssuesReported: 43,
      reportedCount: 11,
      verifiedCount: 8,
      inProgressCount: 15,
      resolvedCount: 9,
      communityActivitiesCount: 6,
      mappableIssuesCount: 41,
    });
    mockedGetFeedIssues.mockResolvedValueOnce({
      success: true,
      issues: [
        {
          ...sampleRecentIssue,
          id: "new-issue-1",
          title: "Newly Reported Streetlight Outage",
        },
      ],
      pagination: { page: 1, pageSize: 4, totalItems: 2, totalPages: 1 },
    });

    await user.click(screen.getByRole("button", { name: /Report an Issue/i }));
    await user.click(
      screen.getByRole("button", { name: /Submit Mock Issue/i })
    );

    expect(
      await within(recentSection).findByText(
        "Newly Reported Streetlight Outage"
      )
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(within(statsSection).getByText("43")).toBeInTheDocument();
    });

    expect(mockedGetFeedIssues).toHaveBeenCalledTimes(2);
    expect(mockedGetPublicMapIssues).toHaveBeenCalledTimes(2);
    expect(mockedGetPublicIssueStats).toHaveBeenCalledTimes(2);
    // Community activities are not created by citizen issue submissions
    expect(mockedGetCommunityActivities).toHaveBeenCalledTimes(1);
  });

  it("disconnects observers and aborts in-flight requests cleanly on unmount", async () => {
    const io = installMockIntersectionObserver();
    const capturedSignals: AbortSignal[] = [];

    mockedGetFeedIssues.mockImplementation(
      (_params, signal) =>
        new Promise(() => {
          if (signal) capturedSignals.push(signal);
        })
    );
    mockedGetPublicMapIssues.mockImplementation(
      (_params, signal) =>
        new Promise(() => {
          if (signal) capturedSignals.push(signal);
        })
    );
    mockedGetPublicIssueStats.mockImplementation(
      (signal) =>
        new Promise(() => {
          if (signal) capturedSignals.push(signal);
        })
    );
    mockedGetCommunityActivities.mockImplementation(
      (_params, signal) =>
        new Promise(() => {
          if (signal) capturedSignals.push(signal);
        })
    );

    const { unmount } = renderHome();
    const { recentSection, mapSection, statsSection, activitySection } =
      getHomepageSectionElements();

    io.triggerElement(recentSection, true);
    io.triggerElement(mapSection, true);
    io.triggerElement(statsSection, true);
    io.triggerElement(activitySection, true);

    expect(capturedSignals).toHaveLength(4);
    for (const signal of capturedSignals) {
      expect(signal.aborted).toBe(false);
    }

    unmount();

    for (const rec of io.records) {
      expect(rec.disconnected).toBe(true);
    }
    for (const signal of capturedSignals) {
      expect(signal.aborted).toBe(true);
    }
  });
});
