import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { IssueStatusChip } from "../IssueStatusChip";
import { IssueStatusLegend } from "../IssueStatusLegend";
import {
  computePublicMapSummary,
  filterPublicMapIssues,
  getIssueStatusPresentation,
  getPublicStatusGroup,
  isPublicMapStatus,
  PUBLIC_MAP_ALLOWED_STATUSES,
  PUBLIC_STATUS_GROUP_DEFINITIONS,
} from "../../utils/issueStatusPresentation";
import {
  clusterPublicMapIssues,
  filterMappablePublicIssues,
  formatPublicLocation,
  isValidCoordinates,
} from "../../utils/mapCoordinates";
import { selectFeaturedCommunityActivity } from "../../utils/featuredActivitySelector";
import type { Issue, IssueStatus, PublicMapIssue } from "../../types/issue";

describe("IssueStatusChip & Status Presentation", () => {
  const expectedStatusCases: Array<{
    status: IssueStatus;
    label: string;
    colorToken: string;
    publicGroup: string;
  }> = [
    { status: "REPORTED", label: "Reported", colorToken: "bg-blue-600", publicGroup: "REPORTED" },
    { status: "VERIFIED", label: "Verified", colorToken: "bg-purple-600", publicGroup: "VERIFIED" },
    { status: "REJECTED", label: "Rejected", colorToken: "bg-red-700", publicGroup: "EXCLUDED" },
    { status: "PERMISSION_PENDING", label: "Permission Pending", colorToken: "bg-amber-400", publicGroup: "IN_PROGRESS" },
    { status: "FUNDRAISING", label: "Fundraising", colorToken: "bg-orange-700", publicGroup: "IN_PROGRESS" },
    { status: "GOAL_REACHED", label: "Goal Reached", colorToken: "bg-teal-700", publicGroup: "IN_PROGRESS" },
    { status: "PLANNED", label: "Planned", colorToken: "bg-indigo-600", publicGroup: "IN_PROGRESS" },
    { status: "ONGOING", label: "Ongoing", colorToken: "bg-green-700", publicGroup: "IN_PROGRESS" },
    { status: "COMPLETED", label: "Completed", colorToken: "bg-emerald-700", publicGroup: "RESOLVED" },
    { status: "RESOLVED", label: "Resolved", colorToken: "bg-green-900", publicGroup: "RESOLVED" },
  ];

  it("renders readable labels and consistent status colour tokens across all IssueStatus values", () => {
    for (const tc of expectedStatusCases) {
      const { unmount } = render(
        <IssueStatusChip status={tc.status} variant="marker" surface="solid" />
      );
      const chip = screen.getByText(tc.label).closest("[data-status]");
      expect(chip).toBeInTheDocument();
      expect(chip).toHaveAttribute("data-status", tc.status);
      expect(chip).toHaveAttribute("data-status-group", tc.publicGroup);
      expect(chip?.className).toContain(tc.colorToken);
      unmount();
    }
  });

  it("excludes REJECTED from public map allowed statuses", () => {
    expect(isPublicMapStatus("REJECTED")).toBe(false);
    expect(getPublicStatusGroup("REJECTED")).toBe("EXCLUDED");
    expect(PUBLIC_MAP_ALLOWED_STATUSES).not.toContain("REJECTED");

    for (const status of PUBLIC_MAP_ALLOWED_STATUSES) {
      expect(isPublicMapStatus(status)).toBe(true);
    }
  });

  it("renders full legend matching exact marker status chips and excludes REJECTED", () => {
    render(<IssueStatusLegend variant="full" />);

    expect(screen.getAllByText("Reported").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("Verified").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("In Progress")).toBeInTheDocument();
    expect(screen.getAllByText("Resolved").length).toBeGreaterThanOrEqual(2);

    for (const group of Object.values(PUBLIC_STATUS_GROUP_DEFINITIONS)) {
      for (const status of group.statuses) {
        const presentation = getIssueStatusPresentation(status);
        const matches = screen.getAllByText(presentation.label);
        const chipEl = matches.find((el) => el.closest("[data-status]")?.getAttribute("data-status") === status);
        expect(chipEl?.closest("[data-status]")?.className).toContain(
          presentation.solidClasses.split(" ")[0]!
        );
      }
    }

    expect(screen.queryByText("Rejected")).not.toBeInTheDocument();
  });

  it("renders compact legend swatches matching exact marker status colours", () => {
    const { container } = render(<IssueStatusLegend variant="compact" />);
    for (const status of PUBLIC_MAP_ALLOWED_STATUSES) {
      const swatch = container.querySelector(`[data-legend-status="${status}"]`);
      expect(swatch).toBeInTheDocument();
      expect(swatch?.className).toContain(
        getIssueStatusPresentation(status).solidClasses.split(" ")[0]!
      );
    }
  });
});

describe("Map Coordinates, Clustering, Filtering & Featured Activity Utilities", () => {
  it("validates coordinates and rejects NaN, (0,0), and out-of-range values", () => {
    expect(isValidCoordinates({ latitude: 9.9312, longitude: 76.2673 })).toBe(true);
    expect(isValidCoordinates({ latitude: 0, longitude: 0 })).toBe(false);
    expect(isValidCoordinates({ latitude: Number.NaN, longitude: 76.2 })).toBe(false);
    expect(isValidCoordinates({ latitude: 95, longitude: 76.2 })).toBe(false);
    expect(isValidCoordinates({ latitude: 10, longitude: -185 })).toBe(false);
    expect(isValidCoordinates(null)).toBe(false);
  });

  it("filters and summarizes public map issues excluding REJECTED and invalid coords", () => {
    const issues: PublicMapIssue[] = [
      {
        id: "1",
        title: "Broken Pipe",
        categoryId: "cat-water",
        categoryName: "Water",
        status: "REPORTED",
        location: { coordinates: { latitude: 9.93, longitude: 76.26 }, locality: "Fort Kochi" },
      },
      {
        id: "2",
        title: "Park Lamp Upgrade",
        categoryId: "cat-light",
        categoryName: "Lighting",
        status: "FUNDRAISING",
        location: { coordinates: { latitude: 9.94, longitude: 76.27 }, city: "Kochi" },
      },
      {
        id: "3",
        title: "Drainage Cleared",
        categoryId: "cat-water",
        categoryName: "Water",
        status: "RESOLVED",
        location: { coordinates: { latitude: 9.95, longitude: 76.28 } },
      },
      {
        id: "4",
        title: "Rejected Report",
        categoryId: "cat-water",
        categoryName: "Water",
        status: "REJECTED",
        location: { coordinates: { latitude: 9.96, longitude: 76.29 } },
      },
      {
        id: "5",
        title: "Invalid Zero Coords",
        categoryId: "cat-water",
        categoryName: "Water",
        status: "VERIFIED",
        location: { coordinates: { latitude: 0, longitude: 0 } },
      },
    ];

    const mappable = filterMappablePublicIssues(issues);
    expect(mappable.map((i) => i.id)).toEqual(["1", "2", "3", "4"]);

    const publicOnly = filterPublicMapIssues(mappable, { statusGroup: "ALL" });
    expect(publicOnly.map((i) => i.id)).toEqual(["1", "2", "3"]);

    const inProgressOnly = filterPublicMapIssues(mappable, { statusGroup: "IN_PROGRESS" });
    expect(inProgressOnly.map((i) => i.id)).toEqual(["2"]);

    const summary = computePublicMapSummary(publicOnly);
    expect(summary).toEqual({ total: 3, reported: 1, verified: 0, inProgress: 1, resolved: 1 });
    expect(formatPublicLocation(issues[2]!.location)).toBe("Neighbourhood pin");
  });

  it("clusters nearby markers when zoomed out and separates them when zoomed in", () => {
    const nearby: PublicMapIssue[] = Array.from({ length: 6 }, (_, i) => ({
      id: `n-${i}`,
      title: `Issue ${i}`,
      categoryId: "cat-1",
      categoryName: "Roads",
      status: "REPORTED",
      location: { coordinates: { latitude: 9.93 + i * 0.0005, longitude: 76.26 + i * 0.0005 } },
    }));

    const zoomedOut = clusterPublicMapIssues(nearby, 10, null);
    expect(zoomedOut.some((item) => item.type === "cluster")).toBe(true);

    const zoomedIn = clusterPublicMapIssues(nearby, 15, null);
    expect(zoomedIn).toHaveLength(6);
    expect(zoomedIn.every((item) => item.type === "issue")).toBe(true);
  });

  it("deterministically selects open-participation upcoming PUBLIC community activity first", () => {
    const makeActivity = (overrides: Partial<Issue>): Issue => ({
      id: "a-1",
      createdBy: "u-1",
      title: "Base Activity",
      description: "Desc",
      category: "cat-1",
      images: [],
      visibility: "PUBLIC",
      location: { address: "Addr", coordinates: { latitude: 9.93, longitude: 76.26 } },
      status: "PLANNED",
      isCommunityIssue: true,
      ...overrides,
    });

    const nowMs = new Date("2026-07-01T00:00:00.000Z").getTime();
    const picked = selectFeaturedCommunityActivity(
      [
        makeActivity({ id: "priv", visibility: "PRIVATE", status: "ONGOING" }),
        makeActivity({ id: "non-comm", isCommunityIssue: false, status: "ONGOING" }),
        makeActivity({ id: "resolved", status: "RESOLVED", updatedAt: "2026-07-05T00:00:00.000Z" }),
        makeActivity({
          id: "planned-later",
          status: "PLANNED",
          executionDetails: { expectedStartDate: "2026-07-20" },
        }),
        makeActivity({
          id: "planned-soonest",
          status: "FUNDRAISING",
          executionDetails: { expectedStartDate: "2026-07-05" },
        }),
      ],
      nowMs
    );

    expect(picked?.id).toBe("planned-soonest");
    expect(selectFeaturedCommunityActivity([makeActivity({ visibility: "PRIVATE" })], nowMs)).toBeNull();
  });
});
