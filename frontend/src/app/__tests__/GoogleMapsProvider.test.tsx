import { useState } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { __resetModuleState as resetAPIProviderState } from "@vis.gl/react-google-maps";
import { GoogleMapsProvider } from "../GoogleMapsProvider";
import { IssueMap } from "../../features/issues/components/map/IssueMap";
import { IssueLocationPicker } from "../../features/issues/components/IssueLocationPicker";
import { IssueLocationPreviewMap } from "../../features/admin/components/IssueLocationPreviewMap";
import {
  GOOGLE_MAPS_AUTH_FAILURE_NOTICE,
  getGoogleMapsConfig,
  registerGoogleMapsAuthFailureListener,
} from "../../features/issues/config/googleMaps";
import type {
  IssueLocation,
  PublicMapIssue,
} from "../../features/issues/types/issue";

const {
  importLibrarySpy,
  panToSpy,
  setZoomSpy,
  fitBoundsSpy,
  geocodeSpy,
  fetchAutocompleteSuggestionsSpy,
  fetchFieldsSpy,
  mapConstructorSpy,
} = vi.hoisted(() => ({
  importLibrarySpy: vi.fn(),
  panToSpy: vi.fn(),
  setZoomSpy: vi.fn(),
  fitBoundsSpy: vi.fn(),
  geocodeSpy: vi.fn(),
  fetchAutocompleteSuggestionsSpy: vi.fn(),
  fetchFieldsSpy: vi.fn(),
  mapConstructorSpy: vi.fn(),
}));

let shouldFailImportLibrary = false;

function createMockMapInstance(div: HTMLElement) {
  return {
    __div: div,
    panTo: panToSpy,
    setZoom: setZoomSpy,
    getZoom: () => 13,
    fitBounds: fitBoundsSpy,
    setOptions: vi.fn(),
    moveCamera: vi.fn(),
    getDiv: () => div,
    addListener: vi.fn(() => ({ remove: vi.fn() })),
  };
}

function getMockLibrary(name: string) {
  if (name === "marker") {
    class MockAdvancedMarkerElement {
      private _map: { __div?: HTMLElement } | null = null;
      private _content: HTMLElement | null = null;
      position: unknown = null;
      title = "";
      zIndex = 0;
      gmpDraggable = false;
      gmpClickable = false;
      dataset: Record<string, string> = {};
      anchorLeft?: string;
      anchorTop?: string;
      addEventListener = vi.fn();
      removeEventListener = vi.fn();

      get map() {
        return this._map;
      }
      set map(nextMap: { __div?: HTMLElement } | null) {
        if (!nextMap && this._content?.parentNode) {
          this._content.remove();
        }
        this._map = nextMap;
        if (nextMap?.__div && this._content) {
          nextMap.__div.appendChild(this._content);
        }
      }
      get content() {
        return this._content;
      }
      set content(el: HTMLElement | null) {
        if (this._content?.parentNode) {
          this._content.remove();
        }
        this._content = el;
        if (this._map?.__div && el) {
          this._map.__div.appendChild(el);
        }
      }
    }

    class MockPinElement {
      element = document.createElement("div");
      appendChild = vi.fn();
    }

    return {
      AdvancedMarkerElement: MockAdvancedMarkerElement,
      PinElement: MockPinElement,
    };
  }

  if (name === "places") {
    class MockAutocompleteSessionToken {}
    return {
      AutocompleteSessionToken: MockAutocompleteSessionToken,
      AutocompleteSuggestion: {
        fetchAutocompleteSuggestions: fetchAutocompleteSuggestionsSpy,
      },
    };
  }

  if (name === "geocoding") {
    class MockGeocoder {
      geocode = geocodeSpy;
    }
    return {
      Geocoder: MockGeocoder,
    };
  }

  return {};
}

function installGoogleMapsGlobal() {
  class MockLatLng {
    private readonly latVal: number;
    private readonly lngVal: number;
    constructor(lat: number, lng: number) {
      this.latVal = lat;
      this.lngVal = lng;
    }
    lat() {
      return this.latVal;
    }
    lng() {
      return this.lngVal;
    }
    equals(other: MockLatLng) {
      return this.latVal === other.lat() && this.lngVal === other.lng();
    }
  }

  class MockLatLngBounds {
    private points: MockLatLng[] = [];
    extend(pt: { lat: number; lng: number }) {
      this.points.push(new MockLatLng(pt.lat, pt.lng));
      return this;
    }
    getNorthEast() {
      return this.points[0] ?? new MockLatLng(0, 0);
    }
    getSouthWest() {
      return this.points[this.points.length - 1] ?? new MockLatLng(0, 0);
    }
  }

  (window as unknown as { google: unknown }).google = {
    maps: {
      version: "3.65.0",
      marker: getMockLibrary("marker"),
      importLibrary: vi.fn((name: string) => {
        importLibrarySpy(name);
        if (shouldFailImportLibrary) {
          return Promise.reject(new Error("Simulated Maps library load failure"));
        }
        return Promise.resolve(getMockLibrary(name));
      }),
      Map: class {
        constructor(div: HTMLElement, options: unknown) {
          mapConstructorSpy(options);
          return createMockMapInstance(div);
        }
      },
      LatLngBounds: MockLatLngBounds,
      Settings: {
        getInstance: () => ({}),
      },
      event: {
        addListener: vi.fn(() => ({ remove: vi.fn() })),
        clearInstanceListeners: vi.fn(),
      },
    },
  };
}

const sampleIssues: PublicMapIssue[] = [
  {
    id: "iss-1",
    title: "Broken Streetlight on MG Road",
    categoryId: "cat-1",
    categoryName: "Lighting",
    status: "VERIFIED",
    location: {
      coordinates: { latitude: 9.975, longitude: 76.283 },
      locality: "Ernakulam",
      city: "Kochi",
    },
    isCommunityIssue: false,
    createdAt: "2026-06-15T10:00:00.000Z",
  },
];

describe("GoogleMapsProvider single-initialization integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetAPIProviderState();
    shouldFailImportLibrary = false;
    installGoogleMapsGlobal();
    vi.stubEnv("VITE_GOOGLE_MAPS_API_KEY", "test-shared-maps-key");
    vi.stubEnv("VITE_GOOGLE_MAPS_ID", "test-shared-map-id");

    geocodeSpy.mockResolvedValue({
      results: [
        {
          formatted_address: "MG Road, Kochi, Kerala 682016",
          address_components: [
            { long_name: "Ernakulam", types: ["sublocality_level_1"] },
            { long_name: "Kochi", types: ["locality"] },
            { long_name: "Kerala", types: ["administrative_area_level_1"] },
            { long_name: "682016", types: ["postal_code"] },
          ],
        },
      ],
    });

    fetchFieldsSpy.mockResolvedValue(undefined);
    fetchAutocompleteSuggestionsSpy.mockResolvedValue({
      suggestions: [
        {
          placePrediction: {
            placeId: "place-1",
            mainText: { toString: () => "Marine Drive" },
            secondaryText: { toString: () => "Kochi, Kerala" },
            text: { toString: () => "Marine Drive, Kochi, Kerala" },
            toPlace: () => ({
              location: { lat: () => 9.9816, lng: () => 76.274 },
              formattedAddress: "Marine Drive, Kochi, Kerala 682031",
              displayName: "Marine Drive",
              addressComponents: [
                { longText: "Ernakulam", types: ["sublocality_level_1"] },
                { longText: "Kochi", types: ["locality"] },
                { longText: "Kerala", types: ["administrative_area_level_1"] },
                { longText: "682031", types: ["postal_code"] },
              ],
              fetchFields: fetchFieldsSpy,
            }),
          },
        },
      ],
    });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    resetAPIProviderState();
    delete (window as unknown as { google?: unknown }).google;
  });

  it("shares one APIProvider context across homepage map, location picker, full map, and preview map without parameter conflicts", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const onLocationChange = vi.fn<(_loc: IssueLocation | null) => void>();
    const onSelectIssue = vi.fn();

    function NavigationHarness() {
      const [view, setView] = useState<"home" | "full-map" | "details">("home");
      const [showModal, setShowModal] = useState(false);

      return (
        <GoogleMapsProvider>
          <div>
            <button type="button" onClick={() => setShowModal((prev) => !prev)}>
              Toggle Picker
            </button>
            <button type="button" onClick={() => setView("full-map")}>
              Go Full Map
            </button>
            <button type="button" onClick={() => setView("details")}>
              Go Details
            </button>
            <button type="button" onClick={() => setView("home")}>
              Go Home
            </button>

            {view === "home" && (
              <IssueMap
                issues={sampleIssues}
                onSelectIssue={onSelectIssue}
                mode="preview"
                mapElementId="janfix-homepage-preview-map"
              />
            )}

            {showModal && (
              <IssueLocationPicker
                value={null}
                onChange={onLocationChange}
                onResolutionChange={vi.fn()}
              />
            )}

            {view === "full-map" && (
              <IssueMap
                issues={sampleIssues}
                onSelectIssue={onSelectIssue}
                mode="full"
                mapElementId="janfix-full-neighbourhood-map"
              />
            )}

            {view === "details" && (
              <IssueLocationPreviewMap
                coordinates={{ latitude: 9.975, longitude: 76.283 }}
                address="MG Road, Kochi"
              />
            )}
          </div>
        </GoogleMapsProvider>
      );
    }

    render(<NavigationHarness />);

    await waitFor(() => {
      expect(importLibrarySpy).toHaveBeenCalledWith("places");
      expect(importLibrarySpy).toHaveBeenCalledWith("marker");
      expect(importLibrarySpy).toHaveBeenCalledWith("geocoding");
      expect(
        screen.getByRole("button", {
          name: /Select issue: Broken Streetlight on MG Road/i,
        })
      ).toBeInTheDocument();
    });

    // Clicking marker on homepage preview selects issue
    fireEvent.click(
      screen.getByRole("button", {
        name: /Select issue: Broken Streetlight on MG Road/i,
      })
    );
    expect(onSelectIssue).toHaveBeenCalledWith(sampleIssues[0]);

    // Open IssueLocationPicker while Homepage IssueMap is active (HomePage -> ReportIssueModal)
    fireEvent.click(screen.getByRole("button", { name: "Toggle Picker" }));

    await waitFor(() => {
      expect(
        screen.getByPlaceholderText(/Search for an address, locality, or landmark/i)
      ).toBeInTheDocument();
      expect(screen.getAllByTestId("map")).toHaveLength(2);
    });

    // Close picker and navigate to full map, details preview map, and back to home
    fireEvent.click(screen.getByRole("button", { name: "Toggle Picker" }));
    fireEvent.click(screen.getByRole("button", { name: "Go Full Map" }));
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Reset map view to fit all/i })
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Go Details" }));
    await waitFor(() => {
      expect(screen.getByTestId("map")).toBeInTheDocument();
      expect(mapConstructorSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          mapId: "test-shared-map-id",
        })
      );
    });

    fireEvent.click(screen.getByRole("button", { name: "Go Home" }));
    await waitFor(() => {
      expect(
        screen.getByRole("button", {
          name: /Select issue: Broken Streetlight on MG Road/i,
        })
      ).toBeInTheDocument();
    });

    const conflictWarnings = warnSpy.mock.calls.filter((args) =>
      String(args[0]).includes("already been loaded with different parameters")
    );
    expect(conflictWarnings).toHaveLength(0);
  });

  it("supports Places autocomplete and GPS reverse geocoding inside IssueLocationPicker under shared provider", async () => {
    const onLocationChange = vi.fn();
    const originalGeolocation = navigator.geolocation;
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition: vi.fn((success: PositionCallback) =>
          success({
            coords: {
              latitude: 9.975,
              longitude: 76.283,
              accuracy: 15,
              altitude: null,
              altitudeAccuracy: null,
              heading: null,
              speed: null,
              toJSON: () => ({}),
            },
            timestamp: Date.now(),
            toJSON: () => ({}),
          } as GeolocationPosition)
        ),
      },
    });

    function StatefulPicker() {
      const [loc, setLoc] = useState<IssueLocation | null>(null);
      return (
        <IssueLocationPicker
          value={loc}
          onChange={(next) => {
            setLoc(next);
            onLocationChange(next);
          }}
          onResolutionChange={vi.fn()}
        />
      );
    }

    try {
      render(
        <GoogleMapsProvider>
          <StatefulPicker />
        </GoogleMapsProvider>
      );

      const searchInput = await screen.findByPlaceholderText(
        /Search for an address, locality, or landmark/i
      );

      await waitFor(() => {
        expect(screen.getByTestId("map")).toBeInTheDocument();
      });

      // Places autocomplete flow
      fireEvent.change(searchInput, { target: { value: "Marine Drive" } });

      const suggestionButton = await screen.findByText("Marine Drive");
      fireEvent.click(suggestionButton);

      await waitFor(() => {
        expect(fetchFieldsSpy).toHaveBeenCalled();
        expect(onLocationChange).toHaveBeenCalledWith(
          expect.objectContaining({
            address: "Marine Drive, Kochi, Kerala 682031",
            coordinates: { latitude: 9.9816, longitude: 76.274 },
            city: "Kochi",
          })
        );
        expect(screen.getByText("Confirmed Location:")).toBeInTheDocument();
      });

      // GPS + reverse geocoding flow
      fireEvent.click(screen.getByRole("button", { name: /Detect My Location/i }));

      await waitFor(() => {
        expect(geocodeSpy).toHaveBeenCalledWith({
          location: { lat: 9.975, lng: 76.283 },
        });
        expect(onLocationChange).toHaveBeenLastCalledWith(
          expect.objectContaining({
            address: "MG Road, Kochi, Kerala 682016",
            coordinates: { latitude: 9.975, longitude: 76.283 },
            postalCode: "682016",
          })
        );
      });
    } finally {
      Object.defineProperty(navigator, "geolocation", {
        configurable: true,
        value: originalGeolocation,
      });
    }
  });

  it("handles gm_authFailure globally with accurate non-credential diagnostics across map components", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    function AuthFailureHarness() {
      const [openPicker, setOpenPicker] = useState(false);
      return (
        <GoogleMapsProvider>
          <button type="button" onClick={() => setOpenPicker(true)}>
            Open Picker
          </button>
          <IssueMap
            issues={sampleIssues}
            onSelectIssue={vi.fn()}
            mode="preview"
          />
          <IssueLocationPreviewMap
            coordinates={{ latitude: 9.975, longitude: 76.283 }}
            address="MG Road, Kochi"
          />
          {openPicker && (
            <IssueLocationPicker
              value={null}
              onChange={vi.fn()}
              onResolutionChange={vi.fn()}
            />
          )}
        </GoogleMapsProvider>
      );
    }

    render(<AuthFailureHarness />);

    await waitFor(() => {
      expect(importLibrarySpy).toHaveBeenCalled();
    });

    // Trigger global gm_authFailure BEFORE opening IssueLocationPicker
    act(() => {
      (window as unknown as { gm_authFailure?: () => void }).gm_authFailure?.();
    });

    await waitFor(() => {
      expect(screen.getByText(/Interactive Map Unavailable/i)).toBeInTheDocument();
      expect(screen.getByText("MG Road, Kochi")).toBeInTheDocument();
    });

    // Open IssueLocationPicker afterwards: should still reflect global gm_authFailure
    fireEvent.click(screen.getByRole("button", { name: "Open Picker" }));

    const alerts = await screen.findAllByRole("alert");
    expect(alerts.length).toBeGreaterThanOrEqual(2);
    const pickerAlert = alerts.find(
      (el) => el.textContent === GOOGLE_MAPS_AUTH_FAILURE_NOTICE
    );
    expect(pickerAlert).toBeDefined();
    expect(pickerAlert!.textContent).toContain("demo or daily quota limit");
    expect(pickerAlert!.textContent).toContain("browser console");
    expect(pickerAlert!.textContent).not.toContain("test-shared-maps-key");
    expect(pickerAlert!.textContent).not.toContain("test-shared-map-id");
    expect(errorSpy).toHaveBeenCalled();
    expect(JSON.stringify(errorSpy.mock.calls)).not.toContain(
      "test-shared-maps-key"
    );
  });

  it("surfaces load errors instead of spinning forever when Maps script fails to load", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    shouldFailImportLibrary = true;

    render(
      <GoogleMapsProvider>
        <IssueMap issues={sampleIssues} onSelectIssue={vi.fn()} mode="preview" />
        <IssueLocationPicker
          value={null}
          onChange={vi.fn()}
          onResolutionChange={vi.fn()}
        />
      </GoogleMapsProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Interactive Map Unavailable")).toBeInTheDocument();
      expect(screen.getByText("Google Map failed to load")).toBeInTheDocument();
    });
  });

  it("does not initialize APIProvider when VITE_GOOGLE_MAPS_API_KEY is missing and supports mapId env fallback", () => {
    vi.stubEnv("VITE_GOOGLE_MAPS_API_KEY", "");
    vi.stubEnv("VITE_GOOGLE_MAPS_MAP_ID", "");
    vi.stubEnv("VITE_GOOGLE_MAPS_ID", "  fallback-map-id  ");

    expect(getGoogleMapsConfig()).toEqual({
      apiKey: "",
      mapId: "fallback-map-id",
      region: "IN",
    });

    vi.stubEnv("VITE_GOOGLE_MAPS_MAP_ID", "  primary-map-id  ");
    expect(getGoogleMapsConfig().mapId).toBe("primary-map-id");

    render(
      <GoogleMapsProvider>
        <IssueMap issues={sampleIssues} onSelectIssue={vi.fn()} mode="preview" />
        <IssueLocationPicker
          value={null}
          onChange={vi.fn()}
          onResolutionChange={vi.fn()}
        />
        <IssueLocationPreviewMap
          coordinates={{ latitude: 9.975, longitude: 76.283 }}
          address="MG Road, Kochi"
        />
      </GoogleMapsProvider>
    );

    expect(importLibrarySpy).not.toHaveBeenCalled();
    expect(screen.getByText("Interactive Map Unavailable")).toBeInTheDocument();
    expect(
      screen.getAllByText(/VITE_GOOGLE_MAPS_API_KEY/i).length
    ).toBeGreaterThanOrEqual(3);
  });

  it("chains and restores window.gm_authFailure cleanly via registerGoogleMapsAuthFailureListener", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const w = window as unknown as { gm_authFailure?: () => void };
    const originalHandler = w.gm_authFailure;
    const prevSpy = vi.fn();
    const currentSpy = vi.fn();

    w.gm_authFailure = prevSpy;
    const cleanupListener = registerGoogleMapsAuthFailureListener(currentSpy);

    w.gm_authFailure?.();
    expect(currentSpy).toHaveBeenCalledTimes(1);
    expect(prevSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledTimes(1);

    cleanupListener();
    expect(w.gm_authFailure).toBe(prevSpy);

    w.gm_authFailure = originalHandler;
  });
});
