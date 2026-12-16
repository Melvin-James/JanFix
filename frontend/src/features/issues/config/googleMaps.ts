export const DEFAULT_MAP_CENTER = {
  lat: 9.9312,
  lng: 76.2673, // Kochi, Kerala — matches IssueLocationPicker default
};

export const DEFAULT_MAP_ZOOM = 12;

export function getGoogleMapsConfig(): { apiKey: string; mapId: string } {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || "";
  const mapId =
    import.meta.env.VITE_GOOGLE_MAPS_MAP_ID ||
    import.meta.env.VITE_GOOGLE_MAPS_ID ||
    "";
  return { apiKey, mapId };
}
