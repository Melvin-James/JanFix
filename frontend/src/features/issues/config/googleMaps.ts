export const DEFAULT_MAP_CENTER = {
  lat: 9.9312,
  lng: 76.2673, // Kochi, Kerala — matches IssueLocationPicker default
};

export const DEFAULT_MAP_ZOOM = 12;

export const GOOGLE_MAPS_REGION = "IN";

/**
 * Shared Maps JS libraries required across all JanFix map views:
 * - places: IssueLocationPicker autocomplete & place details
 * - marker: AdvancedMarker and Pin across all map components
 * - geocoding: IssueLocationPicker reverse geocoding
 */
export const GOOGLE_MAPS_LIBRARIES: string[] = [
  "places",
  "marker",
  "geocoding",
];

export const GOOGLE_MAPS_AUTH_FAILURE_NOTICE =
  "Google Maps failed to authorize (gm_authFailure). Possible causes include a demo or daily quota limit, API key or referrer restrictions, disabled Maps/Places/Geocoding APIs, or Cloud Billing settings. Check the browser console for Google Maps' specific error details.";

export const GOOGLE_MAPS_LOAD_ERROR_NOTICE =
  "Google Maps could not be loaded. Check your network connection, content blockers, or Maps API configuration, and inspect the browser console for details.";

export interface GoogleMapsConfig {
  apiKey: string;
  mapId: string;
  region: string;
}

export function getGoogleMapsConfig(): GoogleMapsConfig {
  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || "").trim();
  const mapId = (
    import.meta.env.VITE_GOOGLE_MAPS_MAP_ID ||
    import.meta.env.VITE_GOOGLE_MAPS_ID ||
    ""
  ).trim();
  return { apiKey, mapId, region: GOOGLE_MAPS_REGION };
}

/**
 * Registers a window.gm_authFailure listener while preserving any prior handler.
 * Note: Google Maps invokes gm_authFailure without details and prints the specific
 * cause (e.g. demo quota, key/referrer restriction, billing, disabled API) to console.
 */
export function registerGoogleMapsAuthFailureListener(
  onAuthFailure: () => void
): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }

  const w = window as Window & { gm_authFailure?: () => void };
  const prevAuthFailure = w.gm_authFailure;

  const handleAuthFailure = () => {
    console.error(
      "Google Maps authorization failure (gm_authFailure). Check preceding Google Maps console messages for the exact cause (such as demo/daily quota limits, API key or referrer restrictions, disabled APIs, or Cloud Billing settings)."
    );
    onAuthFailure();
    if (
      typeof prevAuthFailure === "function" &&
      prevAuthFailure !== handleAuthFailure
    ) {
      prevAuthFailure();
    }
  };

  w.gm_authFailure = handleAuthFailure;

  return () => {
    if (w.gm_authFailure === handleAuthFailure) {
      w.gm_authFailure = prevAuthFailure;
    }
  };
}
