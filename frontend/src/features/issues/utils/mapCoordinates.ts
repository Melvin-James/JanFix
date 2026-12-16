import type { Coordinates, PublicMapIssue, PublicMapIssueLocation } from "../types/issue";

export function isValidCoordinates(coords?: Partial<Coordinates> | null): coords is Coordinates {
  if (!coords) return false;
  const { latitude, longitude } = coords;
  if (
    typeof latitude !== "number" ||
    typeof longitude !== "number" ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude)
  ) {
    return false;
  }

  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    return false;
  }

  // Exclude uninitialized (0, 0) Null Island sentinel coordinates
  if (latitude === 0 && longitude === 0) {
    return false;
  }

  return true;
}

export function filterMappablePublicIssues(issues: PublicMapIssue[]): PublicMapIssue[] {
  return issues.filter((issue) => isValidCoordinates(issue.location?.coordinates));
}

export function formatPublicLocation(location?: PublicMapIssueLocation | null): string {
  if (!location) return "Neighbourhood pin";
  const parts = [location.locality, location.city]
    .map((part) => (typeof part === "string" ? part.trim() : ""))
    .filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : "Neighbourhood pin";
}

export interface IssueMapCluster {
  type: "cluster";
  id: string;
  latitude: number;
  longitude: number;
  issues: PublicMapIssue[];
}

export interface IssueMapSingleMarker {
  type: "issue";
  id: string;
  latitude: number;
  longitude: number;
  issue: PublicMapIssue;
}

export type MapRenderableItem = IssueMapCluster | IssueMapSingleMarker;

/**
 * Spatial grid clustering keyed by map zoom so status chips stay visible at
 * practical neighbourhood zoom levels (>= 14) and cluster cleanly when zoomed out.
 */
export function clusterPublicMapIssues(
  issues: PublicMapIssue[],
  zoom: number,
  selectedIssueId?: string | null
): MapRenderableItem[] {
  const validIssues = filterMappablePublicIssues(issues);
  if (validIssues.length === 0) return [];

  // At street/neighbourhood zoom levels (>= 14) or very few issues, show individual status chips
  if (zoom >= 14 || validIssues.length <= 4) {
    return validIssues.map((issue) => ({
      type: "issue" as const,
      id: issue.id,
      latitude: issue.location.coordinates.latitude,
      longitude: issue.location.coordinates.longitude,
      issue,
    }));
  }

  // Cell size in degrees scales inversely with zoom level
  const clampedZoom = Math.max(2, Math.min(13, zoom));
  const cellSizeDeg = 45 / Math.pow(2, clampedZoom);

  const buckets = new Map<string, PublicMapIssue[]>();

  for (const issue of validIssues) {
    // Keep currently selected issue unclustered so its highlighted marker remains visible
    if (selectedIssueId && issue.id === selectedIssueId) {
      buckets.set(`selected:${issue.id}`, [issue]);
      continue;
    }

    const { latitude, longitude } = issue.location.coordinates;
    const cellLat = Math.floor((latitude + 90) / cellSizeDeg);
    const cellLng = Math.floor((longitude + 180) / cellSizeDeg);
    const key = `${cellLat}:${cellLng}`;
    const existing = buckets.get(key);
    if (existing) {
      existing.push(issue);
    } else {
      buckets.set(key, [issue]);
    }
  }

  const items: MapRenderableItem[] = [];
  for (const [key, group] of buckets.entries()) {
    if (group.length === 1) {
      const only = group[0]!;
      items.push({
        type: "issue",
        id: only.id,
        latitude: only.location.coordinates.latitude,
        longitude: only.location.coordinates.longitude,
        issue: only,
      });
    } else {
      const avgLat =
        group.reduce((sum, item) => sum + item.location.coordinates.latitude, 0) /
        group.length;
      const avgLng =
        group.reduce((sum, item) => sum + item.location.coordinates.longitude, 0) /
        group.length;
      items.push({
        type: "cluster",
        id: `cluster:${key}`,
        latitude: avgLat,
        longitude: avgLng,
        issues: group,
      });
    }
  }

  return items;
}
