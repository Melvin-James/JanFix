import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import { MapContainer, useMap, useMapEvents } from "react-leaflet";
import {
  AlertCircle,
  AlertTriangle,
  LoaderCircle,
  MapPin,
  Maximize2,
} from "lucide-react";
import type { PublicMapIssue } from "../../types/issue";
import {
  MAP_TILE_ERROR_NOTICE,
  getMapConfig,
} from "../../config/mapConfig";
import { isPublicMapStatus } from "../../utils/issueStatusPresentation";
import {
  clusterPublicMapIssues,
  filterMappablePublicIssues,
  type IssueMapCluster,
} from "../../utils/mapCoordinates";
import { GeoapifyTileLayer } from "./GeoapifyTileLayer";
import { IssueClusterMarker, IssueMapMarker } from "./IssueMapMarker";
import { IssueMapPreviewCard } from "./IssueMapPreviewCard";

export interface IssueMapProps {
  issues: PublicMapIssue[];
  selectedIssueId?: string | null;
  onSelectIssue: (issue: PublicMapIssue | null) => void;
  mode?: "preview" | "full";
  mapElementId?: string;
  loading?: boolean;
  showFloatingPreview?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  className?: string;
}

interface MapControllerProps {
  mappableIssues: PublicMapIssue[];
  selectedIssueId?: string | null;
  onSelectIssue: (issue: PublicMapIssue | null) => void;
  zoom: number;
  onZoomLevelChange: (zoom: number) => void;
  onMapReady: (map: L.Map | null) => void;
  fitMapToIssues: (map: L.Map, targetIssues: PublicMapIssue[]) => void;
}

const LeafletMapController: React.FC<MapControllerProps> = ({
  mappableIssues,
  selectedIssueId,
  onSelectIssue,
  zoom,
  onZoomLevelChange,
  onMapReady,
  fitMapToIssues,
}) => {
  const map = useMap();
  const hasFittedInitialRef = useRef(false);
  const lastSignatureRef = useRef<string>("");

  useEffect(() => {
    onMapReady(map);
    return () => {
      onMapReady(null);
    };
  }, [map, onMapReady]);

  useMapEvents({
    click: () => {
      onSelectIssue(null);
    },
    zoomend: () => {
      const nextZoom = map.getZoom();
      if (typeof nextZoom === "number" && Number.isFinite(nextZoom)) {
        const rounded = Math.round(nextZoom);
        if (rounded !== zoom) {
          onZoomLevelChange(rounded);
        }
      }
    },
  });

  const issueSignature = useMemo(
    () => mappableIssues.map((i) => i.id).join(","),
    [mappableIssues]
  );

  // Fit bounds when issue set loads or filters change significantly
  useEffect(() => {
    if (mappableIssues.length === 0) return;

    if (
      !hasFittedInitialRef.current ||
      lastSignatureRef.current !== issueSignature
    ) {
      hasFittedInitialRef.current = true;
      lastSignatureRef.current = issueSignature;
      if (!selectedIssueId) {
        fitMapToIssues(map, mappableIssues);
      }
    }
  }, [map, mappableIssues, issueSignature, selectedIssueId, fitMapToIssues]);

  // Pan/zoom cleanly when a marker or list item is selected
  useEffect(() => {
    if (!selectedIssueId) return;
    const target = mappableIssues.find((i) => i.id === selectedIssueId);
    if (!target) return;

    const currentZoom = map.getZoom();
    const targetZoom =
      typeof currentZoom === "number" && currentZoom < 14 ? 14 : currentZoom;

    map.setView(
      [
        target.location.coordinates.latitude,
        target.location.coordinates.longitude,
      ],
      targetZoom,
      { animate: true }
    );
  }, [map, selectedIssueId, mappableIssues]);

  return null;
};

export const IssueMap: React.FC<IssueMapProps> = ({
  issues,
  selectedIssueId = null,
  onSelectIssue,
  mode = "full",
  mapElementId = "janfix-neighbourhood-map",
  loading = false,
  showFloatingPreview = true,
  emptyTitle = "No public issues to display on the map",
  emptyDescription = "Verified and reported public civic issues with valid locations will appear here.",
  className = "",
}) => {
  const { apiKey, defaultCenter, defaultZoom } = getMapConfig();
  const [zoom, setZoom] = useState<number>(defaultZoom);
  const [hasTileError, setHasTileError] = useState(false);
  const mapInstanceRef = useRef<L.Map | null>(null);

  const handleMapReady = useCallback((map: L.Map | null) => {
    mapInstanceRef.current = map;
  }, []);

  // Enforce public status + valid coordinates client-side as defense-in-depth
  const mappableIssues = useMemo(() => {
    const allowedStatusIssues = issues.filter((issue) =>
      isPublicMapStatus(issue.status)
    );
    return filterMappablePublicIssues(allowedStatusIssues);
  }, [issues]);

  const selectedIssue = useMemo(
    () =>
      selectedIssueId
        ? mappableIssues.find((issue) => issue.id === selectedIssueId) ?? null
        : null,
    [mappableIssues, selectedIssueId]
  );

  // Escape key clears selection
  useEffect(() => {
    if (!selectedIssueId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onSelectIssue(null);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [selectedIssueId, onSelectIssue]);

  const fitMapToIssues = useCallback(
    (map: L.Map, targetIssues: PublicMapIssue[]) => {
      if (targetIssues.length === 0) return;

      if (targetIssues.length === 1) {
        const only = targetIssues[0]!;
        map.setView(
          [
            only.location.coordinates.latitude,
            only.location.coordinates.longitude,
          ],
          mode === "preview" ? 13 : 14
        );
        return;
      }

      const bounds = L.latLngBounds(
        targetIssues.map((item) => [
          item.location.coordinates.latitude,
          item.location.coordinates.longitude,
        ])
      );
      if (!bounds.isValid()) return;

      const padding = mode === "preview" ? 36 : 56;
      const size = map.getSize();
      if (size.x > 0 && size.y > 0) {
        map.fitBounds(bounds, { padding: [padding, padding] });
      } else {
        map.setView(bounds.getCenter(), mode === "preview" ? 12 : 13);
      }
    },
    [mode]
  );

  const handleClusterZoom = useCallback(
    (cluster: IssueMapCluster) => {
      const map = mapInstanceRef.current;
      if (!map) return;

      if (cluster.issues.length > 1) {
        const bounds = L.latLngBounds(
          cluster.issues.map((item) => [
            item.location.coordinates.latitude,
            item.location.coordinates.longitude,
          ])
        );

        if (bounds.isValid()) {
          const ne = bounds.getNorthEast();
          const sw = bounds.getSouthWest();
          if (ne.equals(sw)) {
            map.setView(
              [cluster.latitude, cluster.longitude],
              Math.min(17, (map.getZoom() ?? zoom) + 2)
            );
          } else {
            const size = map.getSize();
            if (size.x > 0 && size.y > 0) {
              map.fitBounds(bounds, { padding: [56, 56] });
            } else {
              map.setView(
                [cluster.latitude, cluster.longitude],
                Math.min(17, (map.getZoom() ?? zoom) + 2)
              );
            }
          }
          return;
        }
      }

      map.setView(
        [cluster.latitude, cluster.longitude],
        Math.min(17, (map.getZoom() ?? zoom) + 2)
      );
    },
    [zoom]
  );

  const renderableItems = useMemo(
    () => clusterPublicMapIssues(mappableIssues, zoom, selectedIssueId),
    [mappableIssues, zoom, selectedIssueId]
  );

  const heightClass =
    mode === "preview"
      ? "h-72 sm:h-80 lg:h-[360px]"
      : "h-[52vh] min-h-[340px] lg:h-[600px]";

  if (!apiKey) {
    return (
      <div
        role="alert"
        className={`relative flex flex-col items-center justify-center rounded-xl border border-amber-200 bg-amber-50/70 p-6 text-center ${heightClass} ${className}`.trim()}
      >
        <AlertCircle
          className="h-8 w-8 text-amber-600 mb-2"
          aria-hidden="true"
        />
        <h3 className="text-sm font-semibold text-slate-900">
          Interactive Map Unavailable
        </h3>
        <p className="mt-1 max-w-md text-xs text-slate-600">
          Geoapify API key is not configured (<code>VITE_GEOAPIFY_API_KEY</code>
          ).
          {mappableIssues.length > 0
            ? ` ${mappableIssues.length} public civic ${
                mappableIssues.length === 1 ? "issue is" : "issues are"
              } still available in the issue list.`
            : ""}
        </p>
      </div>
    );
  }

  const initialCenter: [number, number] = mappableIssues[0]
    ? [
        mappableIssues[0].location.coordinates.latitude,
        mappableIssues[0].location.coordinates.longitude,
      ]
    : [defaultCenter.lat, defaultCenter.lng];

  return (
    <div
      className={`relative isolate overflow-hidden rounded-xl border border-slate-200 bg-slate-100 shadow-xs ${heightClass} ${className}`.trim()}
    >
      <MapContainer
        id={mapElementId}
        center={initialCenter}
        zoom={defaultZoom}
        scrollWheelZoom={mode === "full"}
        zoomControl={true}
        className="h-full w-full z-0"
      >
        <GeoapifyTileLayer
          apiKey={apiKey}
          onTileErrorChange={setHasTileError}
        />

        <LeafletMapController
          mappableIssues={mappableIssues}
          selectedIssueId={selectedIssueId}
          onSelectIssue={onSelectIssue}
          zoom={zoom}
          onZoomLevelChange={setZoom}
          onMapReady={handleMapReady}
          fitMapToIssues={fitMapToIssues}
        />

        {renderableItems.map((item) =>
          item.type === "cluster" ? (
            <IssueClusterMarker
              key={item.id}
              cluster={item}
              onZoomCluster={handleClusterZoom}
            />
          ) : (
            <IssueMapMarker
              key={item.id}
              issue={item.issue}
              selected={item.issue.id === selectedIssueId}
              onSelect={(selected) => onSelectIssue(selected)}
            />
          )
        )}
      </MapContainer>

      {mode === "full" && mappableIssues.length > 0 && (
        <button
          type="button"
          onClick={() => {
            onSelectIssue(null);
            if (mapInstanceRef.current) {
              fitMapToIssues(mapInstanceRef.current, mappableIssues);
            }
          }}
          title="Fit map to all visible issues"
          aria-label="Reset map view to fit all visible issues"
          className="absolute top-3 right-3 z-10 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white/95 px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-sm backdrop-blur-xs hover:bg-white hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
        >
          <Maximize2 className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
          <span>Fit All</span>
        </button>
      )}

      {hasTileError && (
        <div
          role="status"
          className="pointer-events-none absolute top-3 left-12 right-12 z-10 flex justify-center"
        >
          <div className="pointer-events-auto inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50/95 px-3 py-1.5 text-[11px] font-medium text-amber-800 shadow-xs">
            <AlertTriangle
              className="h-3.5 w-3.5 shrink-0 text-amber-600"
              aria-hidden="true"
            />
            <span>{MAP_TILE_ERROR_NOTICE}</span>
          </div>
        </div>
      )}

      {/* Loading indicator */}
      {loading && (
        <div
          role="status"
          aria-live="polite"
          className="absolute inset-0 z-20 flex items-center justify-center bg-white/70 backdrop-blur-[1px]"
        >
          <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 shadow-md">
            <LoaderCircle className="h-4 w-4 animate-spin text-blue-600" />
            <span>Loading civic issue markers...</span>
          </div>
        </div>
      )}

      {/* Empty overlay when loaded and no markers exist */}
      {!loading && mappableIssues.length === 0 && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-4">
          <div className="pointer-events-auto max-w-sm rounded-xl border border-slate-200 bg-white/95 p-5 text-center shadow-lg backdrop-blur-xs">
            <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-500">
              <MapPin className="h-5 w-5" aria-hidden="true" />
            </div>
            <h3 className="text-sm font-semibold text-slate-900">
              {emptyTitle}
            </h3>
            <p className="mt-1 text-xs text-slate-500">{emptyDescription}</p>
          </div>
        </div>
      )}

      {/* Selected issue preview card */}
      {showFloatingPreview && selectedIssue && (
        <div className="absolute bottom-6 left-3 right-3 z-20 sm:right-auto sm:w-80">
          <IssueMapPreviewCard
            issue={selectedIssue}
            compact={mode === "preview"}
            onClose={() => onSelectIssue(null)}
          />
        </div>
      )}
    </div>
  );
};

export default IssueMap;
