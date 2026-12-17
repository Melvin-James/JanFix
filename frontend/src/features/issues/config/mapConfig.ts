export interface MapCenter {
  lat: number;
  lng: number;
}

export interface MapConfig {
  apiKey: string;
  defaultCenter: MapCenter;
  defaultZoom: number;
}

export const FALLBACK_MAP_CENTER: MapCenter = {
  lat: 9.9312,
  lng: 76.2673, // Kochi, Kerala
};

export const FALLBACK_MAP_ZOOM = 12;

export const GEOAPIFY_TILE_STYLE = "osm-bright";
export const GEOAPIFY_TILE_MAX_ZOOM = 20;

export const GEOAPIFY_ENDPOINTS = {
  tileTemplate: `https://maps.geoapify.com/v1/tile/${GEOAPIFY_TILE_STYLE}/{z}/{x}/{y}{r}.png`,
  geocodeSearch: "https://api.geoapify.com/v1/geocode/search",
  geocodeReverse: "https://api.geoapify.com/v1/geocode/reverse",
} as const;

export const GEOAPIFY_TILE_ATTRIBUTION =
  'Powered by <a href="https://www.geoapify.com/" target="_blank" rel="noopener noreferrer">Geoapify</a> | &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors, &copy; <a href="https://openmaptiles.org/" target="_blank" rel="noopener noreferrer">OpenMapTiles</a>';

export const MAP_SEARCH_DEFAULTS = {
  countryCode: "in",
  language: "en",
  limit: 5,
  minQueryLength: 3,
  debounceMs: 600,
  reverseCoordPrecision: 5,
  maxCacheEntries: 100,
  quotaCooldownMs: 60_000,
} as const;

export const MAP_TILE_ERROR_NOTICE =
  "Map tiles failed to load from Geoapify. Verify your network connection, API key validity, domain restrictions, or daily quota.";

function parseBoundedNumber(
  raw: string | undefined,
  min: number,
  max: number,
  fallback: number
): number {
  if (!raw || !raw.trim()) {
    return fallback;
  }
  const parsed = Number(raw.trim());
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    return fallback;
  }
  return parsed;
}

export function getDefaultMapCenter(): MapCenter {
  return {
    lat: parseBoundedNumber(
      import.meta.env.VITE_MAP_DEFAULT_LATITUDE,
      -90,
      90,
      FALLBACK_MAP_CENTER.lat
    ),
    lng: parseBoundedNumber(
      import.meta.env.VITE_MAP_DEFAULT_LONGITUDE,
      -180,
      180,
      FALLBACK_MAP_CENTER.lng
    ),
  };
}

export function getDefaultMapZoom(): number {
  return Math.round(
    parseBoundedNumber(
      import.meta.env.VITE_MAP_DEFAULT_ZOOM,
      1,
      GEOAPIFY_TILE_MAX_ZOOM,
      FALLBACK_MAP_ZOOM
    )
  );
}

export const DEFAULT_MAP_CENTER: MapCenter = FALLBACK_MAP_CENTER;
export const DEFAULT_MAP_ZOOM: number = FALLBACK_MAP_ZOOM;

export function getMapConfig(): MapConfig {
  const apiKey = (import.meta.env.VITE_GEOAPIFY_API_KEY || "").trim();
  return {
    apiKey,
    defaultCenter: getDefaultMapCenter(),
    defaultZoom: getDefaultMapZoom(),
  };
}

export function getGeoapifyTileUrl(apiKey: string): string {
  return `${GEOAPIFY_ENDPOINTS.tileTemplate}?apiKey=${encodeURIComponent(
    apiKey.trim()
  )}`;
}
