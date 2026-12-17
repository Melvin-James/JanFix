import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  clearGeocodingCache,
  GeocodingServiceError,
  reverseGeocodeCoordinates,
  searchLocations,
} from "../geocodingService";
import {
  GEOAPIFY_TILE_ATTRIBUTION,
  getGeoapifyTileUrl,
  getMapConfig,
} from "../../config/mapConfig";

describe("mapConfig & Geoapify geocodingService", () => {
  beforeEach(() => {
    clearGeocodingCache();
    vi.restoreAllMocks();
    vi.stubEnv("VITE_GEOAPIFY_API_KEY", "test-geoapify-secret");
    vi.stubEnv("VITE_MAP_DEFAULT_LATITUDE", "");
    vi.stubEnv("VITE_MAP_DEFAULT_LONGITUDE", "");
    vi.stubEnv("VITE_MAP_DEFAULT_ZOOM", "");
  });

  afterEach(() => {
    clearGeocodingCache();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("reads Kochi defaults, validates env overrides, and formats Geoapify tile URL and attribution", () => {
    const defaults = getMapConfig();
    expect(defaults).toEqual({
      apiKey: "test-geoapify-secret",
      defaultCenter: { lat: 9.9312, lng: 76.2673 },
      defaultZoom: 12,
    });

    vi.stubEnv("VITE_MAP_DEFAULT_LATITUDE", "10.0159");
    vi.stubEnv("VITE_MAP_DEFAULT_LONGITUDE", "76.3419");
    vi.stubEnv("VITE_MAP_DEFAULT_ZOOM", "14");
    expect(getMapConfig()).toEqual({
      apiKey: "test-geoapify-secret",
      defaultCenter: { lat: 10.0159, lng: 76.3419 },
      defaultZoom: 14,
    });

    // Invalid coordinates fall back cleanly
    vi.stubEnv("VITE_MAP_DEFAULT_LATITUDE", "999");
    vi.stubEnv("VITE_MAP_DEFAULT_ZOOM", "NaN");
    expect(getMapConfig().defaultCenter.lat).toBe(9.9312);
    expect(getMapConfig().defaultZoom).toBe(12);

    const tileUrl = getGeoapifyTileUrl("my-key");
    expect(tileUrl).toBe(
      "https://maps.geoapify.com/v1/tile/osm-bright/{z}/{x}/{y}{r}.png?apiKey=my-key"
    );
    expect(GEOAPIFY_TILE_ATTRIBUTION).toContain("Geoapify");
    expect(GEOAPIFY_TILE_ATTRIBUTION).toContain("OpenStreetMap");
    expect(GEOAPIFY_TILE_ATTRIBUTION).toContain("OpenMapTiles");
  });

  it("searches locations with India filter + Kochi proximity bias, extracts address components, and caches repeated queries", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        results: [
          {
            place_id: "geo-1",
            lat: 9.9816,
            lon: 76.274,
            address_line1: "Marine Drive",
            address_line2: "Ernakulam, Kochi, Kerala 682031, India",
            formatted: "Marine Drive, Ernakulam, Kochi, Kerala 682031, India",
            suburb: "Ernakulam",
            city: "Kochi",
            state: "Kerala",
            postcode: "682031",
          },
          {
            // Missing optional fields remain undefined without fabricating data
            place_id: "geo-2",
            lat: 10.0261,
            lon: 76.3125,
            formatted: "Edappally, Kerala, India",
            state: "Kerala",
          },
        ],
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const results = await searchLocations("Marine Drive");
    expect(results).toHaveLength(2);
    expect(results[0]).toEqual({
      placeId: "geo-1",
      mainText: "Marine Drive",
      secondaryText: "Ernakulam, Kochi, Kerala 682031, India",
      fullText: "Marine Drive, Ernakulam, Kochi, Kerala 682031, India",
      location: {
        address: "Marine Drive, Ernakulam, Kochi, Kerala 682031, India",
        coordinates: { latitude: 9.9816, longitude: 76.274 },
        locality: "Ernakulam",
        city: "Kochi",
        state: "Kerala",
        postalCode: "682031",
      },
    });
    expect(results[1]?.location).toEqual({
      address: "Edappally, Kerala, India",
      coordinates: { latitude: 10.0261, longitude: 76.3125 },
      state: "Kerala",
    });

    const calledUrl = new URL(fetchMock.mock.calls[0]![0] as string);
    expect(calledUrl.origin + calledUrl.pathname).toBe(
      "https://api.geoapify.com/v1/geocode/search"
    );
    expect(calledUrl.searchParams.get("filter")).toBe("countrycode:in");
    expect(calledUrl.searchParams.get("bias")).toBe("proximity:76.2673,9.9312");
    expect(calledUrl.searchParams.get("limit")).toBe("5");

    // Repeated case-insensitive query uses cache (0 extra requests)
    const cached = await searchLocations("  marine drive ");
    expect(cached).toEqual(results);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reverse geocodes sending only coordinates, preserves full selected coordinates, and caches nearby points", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        results: [
          {
            formatted: "MG Road, Ernakulam, Kochi, Kerala 682016, India",
            suburb: "Ernakulam",
            city: "Kochi",
            state: "Kerala",
            postcode: "682016",
          },
        ],
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const loc = await reverseGeocodeCoordinates(9.975123, 76.283456);
    expect(loc).toEqual({
      address: "MG Road, Ernakulam, Kochi, Kerala 682016, India",
      coordinates: { latitude: 9.975123, longitude: 76.283456 },
      locality: "Ernakulam",
      city: "Kochi",
      state: "Kerala",
      postalCode: "682016",
    });

    const calledUrl = new URL(fetchMock.mock.calls[0]![0] as string);
    expect(calledUrl.origin + calledUrl.pathname).toBe(
      "https://api.geoapify.com/v1/geocode/reverse"
    );
    expect(Array.from(calledUrl.searchParams.keys()).sort()).toEqual([
      "apiKey",
      "format",
      "lang",
      "lat",
      "limit",
      "lon",
    ]);

    // Same rounded coordinate grid uses cache without duplicate HTTP call
    const loc2 = await reverseGeocodeCoordinates(9.975121, 76.283459);
    expect(loc2?.coordinates).toEqual({ latitude: 9.975121, longitude: 76.283459 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("handles HTTP 429 quota exhaustion with cooldown and never retries or leaks apiKey", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 429,
      json: async () => ({ message: "Limit exceeded" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    let thrown: unknown;
    try {
      await searchLocations("Kaloor");
    } catch (err) {
      thrown = err;
    }

    expect(thrown).toBeInstanceOf(GeocodingServiceError);
    expect((thrown as GeocodingServiceError).code).toBe("QUOTA_EXCEEDED");
    expect((thrown as Error).message).not.toContain("test-geoapify-secret");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Subsequent call during cooldown fails fast without hitting network
    await expect(reverseGeocodeCoordinates(9.99, 76.3)).rejects.toMatchObject({
      code: "QUOTA_EXCEEDED",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("handles HTTP 401 auth errors and network failures without exposing apiKey", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
      })
      .mockRejectedValueOnce(
        new TypeError("Failed to fetch https://api.geoapify.com?apiKey=test-geoapify-secret")
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(searchLocations("Fort Kochi")).rejects.toMatchObject({
      code: "AUTH_ERROR",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    let netErr: unknown;
    try {
      await reverseGeocodeCoordinates(9.96, 76.24);
    } catch (err) {
      netErr = err;
    }
    expect(netErr).toBeInstanceOf(GeocodingServiceError);
    expect((netErr as GeocodingServiceError).code).toBe("NETWORK_ERROR");
    expect((netErr as Error).message).not.toContain("test-geoapify-secret");
  });
});
