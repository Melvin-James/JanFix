import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { IssueMap } from "../map/IssueMap";
import { IssueLocationPreviewMap } from "../../../admin/components/IssueLocationPreviewMap";
import type { PublicMapIssue } from "../../types/issue";

function createIssue(
  id: string,
  title: string,
  status: PublicMapIssue["status"],
  lat: number,
  lng: number
): PublicMapIssue {
  return {
    id,
    title,
    categoryId: "cat-1",
    categoryName: "Roads",
    status,
    location: {
      coordinates: { latitude: lat, longitude: lng },
      locality: "Kochi",
      city: "Kochi",
    },
    isCommunityIssue: false,
    createdAt: "2026-06-15T10:00:00.000Z",
  };
}

describe("IssueMap & IssueLocationPreviewMap with real Leaflet", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("VITE_GEOAPIFY_API_KEY", "test-leaflet-geoapify-key");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("renders Geoapify tiles with attribution, status chip markers, clustering, cluster zoom, tile error notice, loading and empty states", async () => {
    const manyIssues: PublicMapIssue[] = [
      createIssue("1", "Drainage Block", "REPORTED", 9.9312, 76.2673),
      createIssue("2", "Streetlight Out", "VERIFIED", 9.93121, 76.26731),
      createIssue("3", "Road Repair", "FUNDRAISING", 9.93122, 76.26732),
      createIssue("4", "Park Cleanup", "ONGOING", 9.93123, 76.26733),
      createIssue("5", "Bridge Fixed", "RESOLVED", 9.93124, 76.26734),
    ];

    const onSelectIssue = vi.fn();

    const { container, rerender } = render(
      <IssueMap
        issues={manyIssues}
        onSelectIssue={onSelectIssue}
        mode="full"
        loading={true}
      />
    );

    // Loading state
    expect(
      screen.getByText(/Loading civic issue markers/i)
    ).toBeInTheDocument();

    // Geoapify tile URL + OSM + OpenMapTiles attribution rendered cleanly
    const tiles = container.querySelectorAll<HTMLImageElement>("img.leaflet-tile");
    expect(tiles.length).toBeGreaterThan(0);
    expect(tiles[0]?.src).toContain(
      "https://maps.geoapify.com/v1/tile/osm-bright/"
    );
    expect(container.textContent).toContain("Geoapify");
    expect(container.textContent).toContain("OpenStreetMap");
    expect(container.textContent).toContain("OpenMapTiles");

    // Repeated tile errors trigger non-credential warning without breaking map UI
    fireEvent.error(tiles[0]!);
    fireEvent.error(tiles[0]!);
    expect(
      screen.getByText(/Map tiles failed to load from Geoapify/i)
    ).toBeInTheDocument();

    // Stop loading: at zoom <= 13 with 5 clustered nearby issues, renders cluster badge
    rerender(
      <IssueMap
        issues={manyIssues}
        onSelectIssue={onSelectIssue}
        mode="full"
        loading={false}
      />
    );

    const clusterButton = screen.getByRole("button", {
      name: /Cluster of 5 public issues/i,
    });
    expect(clusterButton).toBeInTheDocument();

    // Clicking cluster zooms in and reveals individual status chip markers after Leaflet zoomend settles
    fireEvent.click(clusterButton);
    expect(
      await screen.findByRole("button", {
        name: /Select issue: Drainage Block, status Reported/i,
      })
    ).toBeInTheDocument();

    // Fit All button is present in full mode
    expect(
      screen.getByRole("button", { name: /Reset map view to fit all/i })
    ).toBeInTheDocument();

    // With <= 4 issues, individual custom status chip markers render cleanly
    rerender(
      <IssueMap
        issues={manyIssues.slice(0, 2)}
        onSelectIssue={onSelectIssue}
        mode="full"
        loading={false}
      />
    );

    const firstMarkerBtn = screen.getByRole("button", {
      name: /Select issue: Drainage Block, status Reported/i,
    });
    expect(firstMarkerBtn).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: /Select issue: Streetlight Out, status Verified/i,
      })
    ).toBeInTheDocument();

    fireEvent.click(firstMarkerBtn);
    expect(onSelectIssue).toHaveBeenCalledWith(manyIssues[0]);

    // Empty state
    rerender(
      <IssueMap
        issues={[]}
        onSelectIssue={onSelectIssue}
        mode="full"
        loading={false}
        emptyTitle="No issues found"
        emptyDescription="Try clearing filters."
      />
    );
    expect(screen.getByText("No issues found")).toBeInTheDocument();
    expect(screen.getByText("Try clearing filters.")).toBeInTheDocument();
  });

  it("renders IssueLocationPreviewMap with Geoapify attribution and handles missing key or coordinates", () => {
    const { container, rerender } = render(
      <IssueLocationPreviewMap
        coordinates={{ latitude: 9.975, longitude: 76.283 }}
        address="MG Road Metro Entrance"
      />
    );

    expect(container.querySelector(".leaflet-container")).toBeInTheDocument();
    expect(container.textContent).toContain("Geoapify");
    expect(container.textContent).toContain("OpenStreetMap");

    // Missing coordinates fallback
    rerender(
      <IssueLocationPreviewMap
        coordinates={null}
        address="MG Road Metro Entrance"
      />
    );
    expect(screen.getByText("MG Road Metro Entrance")).toBeInTheDocument();
    expect(
      screen.getByText(/Exact map pin not recorded/i)
    ).toBeInTheDocument();

    // Missing API key fallback
    vi.stubEnv("VITE_GEOAPIFY_API_KEY", "");
    rerender(
      <IssueLocationPreviewMap
        coordinates={{ latitude: 9.975, longitude: 76.283 }}
        address="MG Road Metro Entrance"
      />
    );
    expect(
      screen.getByText(/Map preview requires VITE_GEOAPIFY_API_KEY/i)
    ).toBeInTheDocument();
  });
});
