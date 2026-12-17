import { useState } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { __resetModuleState as resetAPIProviderState } from "@vis.gl/react-google-maps";
import { GoogleMapsProvider } from "../GoogleMapsProvider";
import { IssueMap } from "../../features/issues/components/map/IssueMap";
import { IssueLocationPicker } from "../../features/issues/components/IssueLocationPicker";
import { IssueLocationPreviewMap } from "../../features/admin/components/IssueLocationPreviewMap";
import type { PublicMapIssue } from "../../features/issues/types/issue";

const sampleIssues: PublicMapIssue[] = [
  {
    id: "iss-loader-1",
    title: "Pothole Near Kaloor Junction",
    categoryId: "cat-1",
    categoryName: "Roads",
    status: "VERIFIED",
    location: {
      coordinates: { latitude: 9.994, longitude: 76.292 },
      locality: "Kaloor",
      city: "Kochi",
    },
    isCommunityIssue: false,
    createdAt: "2026-06-15T10:00:00.000Z",
  },
];

describe("GoogleMapsProvider real loader script injection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetAPIProviderState();
    document
      .querySelectorAll('script[src*="maps.googleapis.com"]')
      .forEach((el) => el.remove());
    delete (window as unknown as { google?: unknown }).google;
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    document
      .querySelectorAll('script[src*="maps.googleapis.com"]')
      .forEach((el) => el.remove());
    delete (window as unknown as { google?: unknown }).google;
    resetAPIProviderState();
  });

  it("injects exactly one Maps JS API script with configured key, libraries, and region across navigation", async () => {
    vi.stubEnv("VITE_GOOGLE_MAPS_API_KEY", "loader-test-key");
    vi.stubEnv("VITE_GOOGLE_MAPS_ID", "loader-map-id");

    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    function AppNavigationShell() {
      const [route, setRoute] = useState<"home" | "map" | "details">("home");
      const [modalOpen, setModalOpen] = useState(false);

      return (
        <GoogleMapsProvider>
          <button type="button" onClick={() => setModalOpen((o) => !o)}>
            Toggle Modal
          </button>
          <button type="button" onClick={() => setRoute("map")}>
            Map Route
          </button>
          <button type="button" onClick={() => setRoute("details")}>
            Details Route
          </button>

          {route === "home" && (
            <IssueMap
              issues={sampleIssues}
              onSelectIssue={vi.fn()}
              mode="preview"
              mapElementId="janfix-homepage-preview-map"
            />
          )}

          {modalOpen && (
            <IssueLocationPicker
              value={null}
              onChange={vi.fn()}
              onResolutionChange={vi.fn()}
            />
          )}

          {route === "map" && (
            <IssueMap
              issues={sampleIssues}
              onSelectIssue={vi.fn()}
              mode="full"
              mapElementId="janfix-full-neighbourhood-map"
            />
          )}

          {route === "details" && (
            <IssueLocationPreviewMap
              coordinates={{ latitude: 9.994, longitude: 76.292 }}
              address="Kaloor Junction, Kochi"
            />
          )}
        </GoogleMapsProvider>
      );
    }

    render(<AppNavigationShell />);

    await waitFor(() => {
      const scripts = document.querySelectorAll<HTMLScriptElement>(
        'script[src*="maps.googleapis.com/maps/api/js"]'
      );
      expect(scripts).toHaveLength(1);
    });

    // Open IssueLocationPicker modal while HomePage map is active, then navigate across routes
    fireEvent.click(screen.getByRole("button", { name: "Toggle Modal" }));
    expect(
      await screen.findByPlaceholderText(
        /Search for an address, locality, or landmark/i
      )
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Toggle Modal" }));
    fireEvent.click(screen.getByRole("button", { name: "Map Route" }));
    fireEvent.click(screen.getByRole("button", { name: "Details Route" }));

    const scripts = document.querySelectorAll<HTMLScriptElement>(
      'script[src*="maps.googleapis.com/maps/api/js"]'
    );
    expect(scripts).toHaveLength(1);

    const parsedUrl = new URL(scripts[0]!.src);
    expect(parsedUrl.searchParams.get("key")).toBe("loader-test-key");
    expect(parsedUrl.searchParams.get("region")).toBe("IN");

    const requestedLibraries = (
      parsedUrl.searchParams.get("libraries") || ""
    ).split(",");
    expect(requestedLibraries).toEqual(
      expect.arrayContaining(["places", "marker", "geocoding"])
    );

    const conflictWarnings = warnSpy.mock.calls.filter((args) =>
      String(args[0]).includes("already been loaded with different parameters")
    );
    expect(conflictWarnings).toHaveLength(0);
  });
});
