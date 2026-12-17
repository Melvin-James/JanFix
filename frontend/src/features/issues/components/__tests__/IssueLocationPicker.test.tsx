import type { ReactNode } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { IssueLocationPicker } from "../IssueLocationPicker";
import {
  clearGeocodingCache,
  GeocodingServiceError,
} from "../../services/geocodingService";
import * as geocodingService from "../../services/geocodingService";
import type { IssueLocation } from "../../types/issue";

const { mockMap, mapState } = vi.hoisted(() => ({
  mockMap: {
    setView: vi.fn(),
    panTo: vi.fn(),
    getZoom: () => 13,
    invalidateSize: vi.fn(),
  },
  mapState: {
    onMapClick: undefined as
      | ((e: { latlng: { lat: number; lng: number } }) => void)
      | undefined,
    onMarkerDragEnd: undefined as
      | ((e: { target: { getLatLng: () => { lat: number; lng: number } } }) => void)
      | undefined,
  },
}));

vi.mock("react-leaflet", () => ({
  MapContainer: ({ children }: { children: ReactNode }) => (
    <div data-testid="picker-mock-map">{children}</div>
  ),
  TileLayer: () => <div data-testid="picker-mock-tile-layer" />,
  Marker: ({
    position,
    draggable,
    eventHandlers,
  }: {
    position: [number, number];
    draggable?: boolean;
    eventHandlers?: {
      dragend?: (e: {
        target: { getLatLng: () => { lat: number; lng: number } };
      }) => void;
    };
  }) => {
    mapState.onMarkerDragEnd = eventHandlers?.dragend;
    return (
      <div
        data-testid="picker-mock-marker"
        data-lat={position[0]}
        data-lng={position[1]}
        data-draggable={String(Boolean(draggable))}
      />
    );
  },
  useMap: () => mockMap,
  useMapEvents: (handlers: {
    click?: (e: { latlng: { lat: number; lng: number } }) => void;
  }) => {
    mapState.onMapClick = handlers.click;
    return mockMap;
  },
}));

vi.mock("../../services/geocodingService", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../services/geocodingService")>();
  return {
    ...actual,
    searchLocations: vi.fn(),
    reverseGeocodeCoordinates: vi.fn(),
  };
});

const mockedSearch = vi.mocked(geocodingService.searchLocations);
const mockedReverse = vi.mocked(geocodingService.reverseGeocodeCoordinates);

describe("IssueLocationPicker (Leaflet + Geoapify)", () => {
  beforeEach(() => {
    clearGeocodingCache();
    vi.clearAllMocks();
    mapState.onMapClick = undefined;
    mapState.onMarkerDragEnd = undefined;
    vi.stubEnv("VITE_GEOAPIFY_API_KEY", "test-geoapify-key");
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("renders configuration warning when VITE_GEOAPIFY_API_KEY is missing", () => {
    vi.stubEnv("VITE_GEOAPIFY_API_KEY", "");
    render(
      <IssueLocationPicker
        value={null}
        onChange={vi.fn()}
        onResolutionChange={vi.fn()}
      />
    );

    expect(
      screen.getByText(/Geoapify API key is not configured/i)
    ).toBeInTheDocument();
    expect(screen.getByText("VITE_GEOAPIFY_API_KEY")).toBeInTheDocument();
  });

  it("supports search-on-submit, debounced search, and selecting a search result without extra reverse geocode", async () => {
    mockedSearch.mockResolvedValue([
      {
        placeId: "res-1",
        mainText: "Marine Drive",
        secondaryText: "Ernakulam, Kochi, Kerala 682031",
        fullText: "Marine Drive, Ernakulam, Kochi, Kerala 682031",
        location: {
          address: "Marine Drive, Ernakulam, Kochi, Kerala 682031",
          coordinates: { latitude: 9.9816, longitude: 76.274 },
          locality: "Ernakulam",
          city: "Kochi",
          state: "Kerala",
          postalCode: "682031",
        },
      },
    ]);

    const onChange = vi.fn();
    const onResolutionChange = vi.fn();
    const onFormSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());

    function Wrapper() {
      return (
        <form onSubmit={onFormSubmit}>
          <IssueLocationPicker
            value={null}
            onChange={onChange}
            onResolutionChange={onResolutionChange}
          />
        </form>
      );
    }

    render(<Wrapper />);

    const input = screen.getByLabelText("Search issue location");
    fireEvent.change(input, { target: { value: "Marine Drive" } });

    // Immediate Enter key submits search without submitting parent modal form
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onFormSubmit).not.toHaveBeenCalled();

    const suggestion = await screen.findByText("Marine Drive");
    expect(mockedSearch).toHaveBeenCalledWith(
      "Marine Drive",
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );

    fireEvent.click(suggestion);

    expect(onChange).toHaveBeenLastCalledWith({
      address: "Marine Drive, Ernakulam, Kochi, Kerala 682031",
      coordinates: { latitude: 9.9816, longitude: 76.274 },
      locality: "Ernakulam",
      city: "Kochi",
      state: "Kerala",
      postalCode: "682031",
    });
    expect(onResolutionChange).toHaveBeenCalledWith("resolved");
    expect(mockMap.setView).toHaveBeenCalledWith([9.9816, 76.274], 16, {
      animate: true,
    });
    expect(mockedReverse).not.toHaveBeenCalled();
  });

  it("debounces live search requests with minimum query length guard", async () => {
    vi.useFakeTimers();
    mockedSearch.mockResolvedValue([]);

    render(
      <IssueLocationPicker
        value={null}
        onChange={vi.fn()}
        onResolutionChange={vi.fn()}
      />
    );

    const input = screen.getByLabelText("Search issue location");

    // Below 3-character minimum length -> does not schedule search
    fireEvent.change(input, { target: { value: "MG" } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(700);
    });
    expect(mockedSearch).not.toHaveBeenCalled();

    // Valid query debounces cleanly
    fireEvent.change(input, { target: { value: "Kaloor" } });
    expect(mockedSearch).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(600);
    });
    expect(mockedSearch).toHaveBeenCalledTimes(1);
    expect(mockedSearch).toHaveBeenCalledWith(
      "Kaloor",
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );
  });

  it("handles map click, marker dragend reverse geocoding, and rejects stale reverse responses", async () => {
    let resolveFirst!: (val: IssueLocation | null) => void;
    let resolveSecond!: (val: IssueLocation | null) => void;

    mockedReverse
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve;
          })
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSecond = resolve;
          })
      );

    let currentVal: IssueLocation | null = null;
    const onChange = vi.fn((loc: IssueLocation | null) => {
      currentVal = loc;
    });
    const onResolutionChange = vi.fn();

    const { rerender } = render(
      <IssueLocationPicker
        value={currentVal}
        onChange={onChange}
        onResolutionChange={onResolutionChange}
      />
    );

    // 1. Click map -> starts first slow reverse geocode
    act(() => {
      mapState.onMapClick?.({ latlng: { lat: 9.95, lng: 76.27 } });
    });

    expect(onResolutionChange).toHaveBeenCalledWith("resolving");
    expect(onChange).toHaveBeenLastCalledWith({
      address: "Coordinates: 9.950000, 76.270000",
      coordinates: { latitude: 9.95, longitude: 76.27 },
    });

    rerender(
      <IssueLocationPicker
        value={currentVal}
        onChange={onChange}
        onResolutionChange={onResolutionChange}
      />
    );

    const marker = screen.getByTestId("picker-mock-marker");
    expect(marker).toHaveAttribute("data-draggable", "true");

    // 2. Drag marker before first request completes -> triggers second reverse geocode
    act(() => {
      mapState.onMarkerDragEnd?.({
        target: { getLatLng: () => ({ lat: 9.99, lng: 76.3 }) },
      });
    });

    expect(mockedReverse).toHaveBeenCalledTimes(2);
    expect(mockedReverse).toHaveBeenNthCalledWith(
      2,
      9.99,
      76.3,
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );

    // Resolve FIRST (stale) response -> must NOT overwrite second location
    await act(async () => {
      resolveFirst({
        address: "Stale Old Address",
        coordinates: { latitude: 9.95, longitude: 76.27 },
      });
    });
    expect(onChange).not.toHaveBeenCalledWith(
      expect.objectContaining({ address: "Stale Old Address" })
    );

    // Resolve SECOND (current) response -> updates confirmed address
    await act(async () => {
      resolveSecond({
        address: "Kaloor Junction, Kochi, Kerala 682017",
        coordinates: { latitude: 9.99, longitude: 76.3 },
        locality: "Kaloor",
        city: "Kochi",
        state: "Kerala",
        postalCode: "682017",
      });
    });

    expect(onChange).toHaveBeenLastCalledWith({
      address: "Kaloor Junction, Kochi, Kerala 682017",
      coordinates: { latitude: 9.99, longitude: 76.3 },
      locality: "Kaloor",
      city: "Kochi",
      state: "Kerala",
      postalCode: "682017",
    });
    expect(onResolutionChange).toHaveBeenLastCalledWith("resolved");
  });

  it("handles GPS detection success (including accuracy warning) and permission denial", async () => {
    mockedReverse.mockResolvedValue({
      address: "Vyttila Hub, Kochi, Kerala 682019",
      coordinates: { latitude: 9.9679, longitude: 76.3183 },
      locality: "Vyttila",
      city: "Kochi",
      state: "Kerala",
      postalCode: "682019",
    });

    const onChange = vi.fn();
    const originalGeo = navigator.geolocation;
    const getCurrentPositionMock = vi.fn();
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: { getCurrentPosition: getCurrentPositionMock },
    });

    try {
      render(
        <IssueLocationPicker
          value={null}
          onChange={onChange}
          onResolutionChange={vi.fn()}
        />
      );

      // Success with accuracy > 100m
      getCurrentPositionMock.mockImplementationOnce((success: PositionCallback) =>
        success({
          coords: {
            latitude: 9.9679,
            longitude: 76.3183,
            accuracy: 180,
          },
        } as GeolocationPosition)
      );

      fireEvent.click(screen.getByRole("button", { name: /Detect My Location/i }));

      await waitFor(() => {
        expect(onChange).toHaveBeenLastCalledWith(
          expect.objectContaining({
            address: "Vyttila Hub, Kochi, Kerala 682019",
          })
        );
        expect(
          screen.getByText(/Current GPS accuracy is ~180 meters/i)
        ).toBeInTheDocument();
      });

      // Permission denied
      getCurrentPositionMock.mockImplementationOnce(
        (_success: PositionCallback, errCb: PositionErrorCallback) =>
          errCb({
            code: 1,
            PERMISSION_DENIED: 1,
            POSITION_UNAVAILABLE: 2,
            TIMEOUT: 3,
            message: "Denied",
          } as GeolocationPositionError)
      );

      fireEvent.click(screen.getByRole("button", { name: /Detect My Location/i }));

      await waitFor(() => {
        expect(
          screen.getByText(/Location permission was denied/i)
        ).toBeInTheDocument();
      });
    } finally {
      Object.defineProperty(navigator, "geolocation", {
        configurable: true,
        value: originalGeo,
      });
    }
  });

  it("displays quota exhaustion error cleanly when Geoapify returns HTTP 429", async () => {
    mockedSearch.mockRejectedValue(
      new GeocodingServiceError(
        "QUOTA_EXCEEDED",
        "Geoapify quota or rate limit exceeded (HTTP 429). You can still click on the map or use GPS coordinates.",
        429
      )
    );

    render(
      <IssueLocationPicker
        value={null}
        onChange={vi.fn()}
        onResolutionChange={vi.fn()}
      />
    );

    const input = screen.getByLabelText("Search issue location");
    fireEvent.change(input, { target: { value: "Edappally" } });
    fireEvent.click(screen.getByRole("button", { name: /^Search$/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Geoapify quota or rate limit exceeded/i)
      ).toBeInTheDocument();
    });
  });
});
