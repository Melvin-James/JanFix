import type { ReactNode } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import IssueFeedPage from "../IssueFeedPage";
import IssueDetailsPage from "../IssueDetailsPage";
import * as issueService from "../../services/issueService";
import { useAuthStore } from "../../../../store/authStore";
import type { Issue } from "../../types/issue";

vi.mock("@vis.gl/react-google-maps", () => ({
  APIProvider: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  Map: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  AdvancedMarker: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  Pin: () => <div />,
  useApiIsLoaded: () => true,
  useMap: () => null,
}));

vi.mock("../../services/issueService", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../services/issueService")>();
  return {
    ...actual,
    getFeedIssues: vi.fn(),
    getActiveIssueCategories: vi.fn(),
    getIssueById: vi.fn(),
    getIssueUpvoteStatus: vi.fn().mockResolvedValue({
      success: true,
      hasUpvoted: false,
      upvoteCount: 5,
    }),
    getCommunityActivityStatus: vi.fn().mockResolvedValue({
      success: true,
      status: {
        isRegistered: false,
        currentParticipants: 0,
        maxCapacity: 0,
        remainingSlots: 0,
        isRegistrationOpen: false,
        requiresCommunityChat: false,
      },
    }),
  };
});

const mockedGetFeedIssues = vi.mocked(issueService.getFeedIssues);
const mockedGetCategories = vi.mocked(issueService.getActiveIssueCategories);
const mockedGetIssueById = vi.mocked(issueService.getIssueById);

const sampleIssue: Issue = {
  id: "iss-feed-1",
  createdBy: "citizen-1",
  reporterName: "Asha Citizen",
  title: "Broken Footpath Near Metro Station",
  description: "Paving stones are displaced and hazardous for pedestrians.",
  category: "cat-1",
  categoryName: "Roads",
  images: [],
  visibility: "PUBLIC",
  location: {
    address: "MG Road Metro Entrance",
    locality: "Ernakulam",
    city: "Kochi",
    coordinates: { latitude: 9.975, longitude: 76.283 },
  },
  status: "VERIFIED",
  createdAt: "2026-06-15T10:00:00.000Z",
};

describe("Citizen IssueFeedPage & IssueDetailsPage Smoke Checks", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("VITE_GOOGLE_MAPS_API_KEY", "test-maps-api-key");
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
      { id: "cat-1", name: "Roads", description: "Roads", isActive: true, createdAt: "2026-01-01", updatedAt: "2026-01-01" },
    ]);
    mockedGetFeedIssues.mockResolvedValue({
      success: true,
      issues: [sampleIssue],
      pagination: { page: 1, pageSize: 12, totalItems: 1, totalPages: 1 },
    });
    mockedGetIssueById.mockResolvedValue({
      success: true,
      issue: sampleIssue,
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("renders IssueFeedPage with existing issues and navbar intact", async () => {
    render(
      <MemoryRouter initialEntries={["/feed"]}>
        <IssueFeedPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Broken Footpath Near Metro Station")).toBeInTheDocument();
    });
    expect(screen.getByRole("link", { name: /^Map$/i })).toHaveAttribute("href", "/map");
  });

  it("renders IssueDetailsPage at /issues/:issueId", async () => {
    render(
      <MemoryRouter initialEntries={["/issues/iss-feed-1"]}>
        <Routes>
          <Route path="/issues/:issueId" element={<IssueDetailsPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Broken Footpath Near Metro Station")).toBeInTheDocument();
    });
    expect(screen.getByText("MG Road Metro Entrance")).toBeInTheDocument();
  });
});
