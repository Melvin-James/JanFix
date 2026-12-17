import {
  GEOAPIFY_ENDPOINTS,
  MAP_SEARCH_DEFAULTS,
  getMapConfig,
} from "../config/mapConfig";
import type { IssueLocation } from "../types/issue";

export type GeocodingErrorCode =
  | "UNCONFIGURED"
  | "QUOTA_EXCEEDED"
  | "AUTH_ERROR"
  | "PROVIDER_ERROR"
  | "NETWORK_ERROR";

export class GeocodingServiceError extends Error {
  readonly code: GeocodingErrorCode;
  readonly status?: number;

  constructor(code: GeocodingErrorCode, message: string, status?: number) {
    super(message);
    this.name = "GeocodingServiceError";
    this.code = code;
    this.status = status;
  }
}

export interface GeoapifyGeocodeResult {
  place_id?: string | number;
  lat?: number;
  lon?: number;
  formatted?: string;
  address_line1?: string;
  address_line2?: string;
  name?: string;
  street?: string;
  housenumber?: string;
  suburb?: string;
  district?: string;
  neighbourhood?: string;
  quarter?: string;
  city?: string;
  town?: string;
  village?: string;
  county?: string;
  state?: string;
  postcode?: string;
  country?: string;
  country_code?: string;
}

interface GeoapifyGeocodeResponse {
  results?: GeoapifyGeocodeResult[];
  message?: string;
  error?: string;
}

export interface LocationSearchResult {
  placeId: string;
  mainText: string;
  secondaryText: string;
  fullText: string;
  location: IssueLocation;
}

const searchCache = new Map<string, LocationSearchResult[]>();
const reverseCache = new Map<string, IssueLocation>();
let quotaCooldownUntil = 0;

function trimOrUndefined(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function setBoundedCache<T>(
  cache: Map<string, T>,
  key: string,
  value: T
): void {
  if (cache.has(key)) {
    cache.delete(key);
  } else if (cache.size >= MAP_SEARCH_DEFAULTS.maxCacheEntries) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) {
      cache.delete(oldestKey);
    }
  }
  cache.set(key, value);
}

function assertQuotaAvailable(): void {
  if (Date.now() < quotaCooldownUntil) {
    throw new GeocodingServiceError(
      "QUOTA_EXCEEDED",
      "Geoapify request limit was reached recently. Please try again shortly or pick a spot directly on the map.",
      429
    );
  }
}

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException
    ? err.name === "AbortError"
    : typeof err === "object" &&
        err !== null &&
        "name" in err &&
        (err as { name?: string }).name === "AbortError";
}

export function extractGeoapifyAddressComponents(
  raw: GeoapifyGeocodeResult
): Omit<IssueLocation, "address" | "coordinates"> {
  const locality =
    trimOrUndefined(raw.suburb) ??
    trimOrUndefined(raw.district) ??
    trimOrUndefined(raw.neighbourhood) ??
    trimOrUndefined(raw.quarter) ??
    trimOrUndefined(raw.village) ??
    trimOrUndefined(raw.town) ??
    trimOrUndefined(raw.city);

  const city =
    trimOrUndefined(raw.city) ??
    trimOrUndefined(raw.town) ??
    trimOrUndefined(raw.village) ??
    trimOrUndefined(raw.county);

  const state = trimOrUndefined(raw.state);
  const postalCode = trimOrUndefined(raw.postcode);

  return {
    ...(locality ? { locality } : {}),
    ...(city ? { city } : {}),
    ...(state ? { state } : {}),
    ...(postalCode ? { postalCode } : {}),
  };
}

function toIssueLocation(
  raw: GeoapifyGeocodeResult,
  overrideCoords?: { latitude: number; longitude: number }
): IssueLocation | null {
  const lat = overrideCoords?.latitude ?? raw.lat;
  const lng = overrideCoords?.longitude ?? raw.lon;

  if (
    typeof lat !== "number" ||
    typeof lng !== "number" ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng)
  ) {
    return null;
  }

  const line1 = trimOrUndefined(raw.address_line1);
  const line2 = trimOrUndefined(raw.address_line2);
  const address =
    trimOrUndefined(raw.formatted) ??
    ([line1, line2].filter(Boolean).join(", ") || trimOrUndefined(raw.name));

  if (!address) {
    return null;
  }

  return {
    address,
    coordinates: { latitude: lat, longitude: lng },
    ...extractGeoapifyAddressComponents(raw),
  };
}

function mapGeocodeFailure(status: number): GeocodingServiceError {
  if (status === 429 || status === 402) {
    quotaCooldownUntil = Date.now() + MAP_SEARCH_DEFAULTS.quotaCooldownMs;
    return new GeocodingServiceError(
      "QUOTA_EXCEEDED",
      "Geoapify quota or rate limit exceeded (HTTP " +
        status +
        "). You can still click on the map or use GPS coordinates.",
      status
    );
  }

  if (status === 401 || status === 403) {
    return new GeocodingServiceError(
      "AUTH_ERROR",
      "Geoapify location request could not be authorized (HTTP " +
        status +
        "). Verify VITE_GEOAPIFY_API_KEY and domain restrictions.",
      status
    );
  }

  return new GeocodingServiceError(
    "PROVIDER_ERROR",
    "Location lookup could not be completed right now.",
    status
  );
}

async function fetchGeoapifyJson(
  url: string,
  signal?: AbortSignal
): Promise<GeoapifyGeocodeResponse> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal,
    });
  } catch (err: unknown) {
    if (isAbortError(err)) {
      throw err;
    }
    throw new GeocodingServiceError(
      "NETWORK_ERROR",
      "Unable to reach location search service. Check your connection or click the map directly."
    );
  }

  if (!response.ok) {
    throw mapGeocodeFailure(response.status);
  }

  return (await response.json()) as GeoapifyGeocodeResponse;
}

export function getReverseCacheKey(lat: number, lng: number): string {
  const precision = MAP_SEARCH_DEFAULTS.reverseCoordPrecision;
  return `${lat.toFixed(precision)},${lng.toFixed(precision)}`;
}

/**
 * Forward geocoding / location search powered by Geoapify (OpenStreetMap data).
 * Scoped to India with proximity bias toward the configured default center (Kochi, Kerala).
 */
export async function searchLocations(
  query: string,
  options?: { signal?: AbortSignal }
): Promise<LocationSearchResult[]> {
  const trimmed = query.trim();
  if (trimmed.length < MAP_SEARCH_DEFAULTS.minQueryLength) {
    return [];
  }

  const { apiKey, defaultCenter } = getMapConfig();
  if (!apiKey) {
    throw new GeocodingServiceError(
      "UNCONFIGURED",
      "Geoapify API key is not configured (VITE_GEOAPIFY_API_KEY)."
    );
  }

  const cacheKey = `${MAP_SEARCH_DEFAULTS.countryCode}:${defaultCenter.lat.toFixed(
    2
  )},${defaultCenter.lng.toFixed(2)}:${trimmed.toLowerCase()}`;
  const cached = searchCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  assertQuotaAvailable();

  const params = new URLSearchParams({
    text: trimmed,
    format: "json",
    limit: String(MAP_SEARCH_DEFAULTS.limit),
    lang: MAP_SEARCH_DEFAULTS.language,
    filter: `countrycode:${MAP_SEARCH_DEFAULTS.countryCode}`,
    bias: `proximity:${defaultCenter.lng},${defaultCenter.lat}`,
    apiKey,
  });

  const payload = await fetchGeoapifyJson(
    `${GEOAPIFY_ENDPOINTS.geocodeSearch}?${params.toString()}`,
    options?.signal
  );

  const rawResults = Array.isArray(payload.results) ? payload.results : [];
  const items: LocationSearchResult[] = [];

  for (let i = 0; i < rawResults.length; i++) {
    const raw = rawResults[i]!;
    const location = toIssueLocation(raw);
    if (!location) continue;

    const mainText =
      trimOrUndefined(raw.address_line1) ??
      trimOrUndefined(raw.name) ??
      trimOrUndefined(raw.street) ??
      trimOrUndefined(raw.suburb) ??
      trimOrUndefined(raw.city) ??
      location.address;

    const secondaryParts = [
      location.locality,
      location.city,
      location.state,
      location.postalCode,
    ].filter(Boolean);
    const secondaryText =
      trimOrUndefined(raw.address_line2) ?? secondaryParts.join(", ");

    items.push({
      placeId: String(raw.place_id ?? `${location.coordinates.latitude},${location.coordinates.longitude}-${i}`),
      mainText,
      secondaryText: secondaryText === mainText ? "" : secondaryText,
      fullText: location.address,
      location,
    });
  }

  setBoundedCache(searchCache, cacheKey, items);
  return items;
}

/**
 * Reverse geocodes exact coordinates via Geoapify.
 * Sends only lat/lon (never private issue details) and caches rounded coordinates.
 */
export async function reverseGeocodeCoordinates(
  latitude: number,
  longitude: number,
  options?: { signal?: AbortSignal }
): Promise<IssueLocation | null> {
  const { apiKey } = getMapConfig();
  if (!apiKey) {
    throw new GeocodingServiceError(
      "UNCONFIGURED",
      "Geoapify API key is not configured (VITE_GEOAPIFY_API_KEY)."
    );
  }

  const cacheKey = getReverseCacheKey(latitude, longitude);
  const cached = reverseCache.get(cacheKey);
  if (cached) {
    return {
      ...cached,
      coordinates: { latitude, longitude },
    };
  }

  assertQuotaAvailable();

  const params = new URLSearchParams({
    lat: String(latitude),
    lon: String(longitude),
    format: "json",
    limit: "1",
    lang: MAP_SEARCH_DEFAULTS.language,
    apiKey,
  });

  const payload = await fetchGeoapifyJson(
    `${GEOAPIFY_ENDPOINTS.geocodeReverse}?${params.toString()}`,
    options?.signal
  );

  const first = Array.isArray(payload.results) ? payload.results[0] : undefined;
  if (!first) {
    return null;
  }

  const resolved = toIssueLocation(first, { latitude, longitude });
  if (!resolved) {
    return null;
  }

  setBoundedCache(reverseCache, cacheKey, resolved);
  return resolved;
}

export function clearGeocodingCache(): void {
  searchCache.clear();
  reverseCache.clear();
  quotaCooldownUntil = 0;
}
