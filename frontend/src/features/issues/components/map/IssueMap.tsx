/// <reference types="@types/google.maps" />
import React, { useEffect, useMemo, useRef, useState, useCallback } from "react";
import {
  Map as GoogleMap,
  useApiIsLoaded,
  useMap,
} from "@vis.gl/react-google-maps";
import { LoaderCircle, MapPin, Maximize2, AlertCircle } from "lucide-react";
import type { PublicMapIssue } from "../../types/issue";
import {
  DEFAULT_MAP_CENTER,
  DEFAULT_MAP_ZOOM,
  GOOGLE_MAPS_AUTH_FAILURE_NOTICE,
  GOOGLE_MAPS_LOAD_ERROR_NOTICE,
  getGoogleMapsConfig,
} from "../../config/googleMaps";
import { useGoogleMapsStatus } from "../../../../app/googleMapsContext";
import { isPublicMapStatus } from "../../utils/issueStatusPresentation";
import {
  clusterPublicMapIssues,
  filterMappablePublicIssues,
  type IssueMapCluster,
} from "../../utils/mapCoordinates";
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

interface MapInnerProps {
  mappableIssues: PublicMapIssue[];
  selectedIssueId?: string | null;
  onSelectIssue: (issue: PublicMapIssue | null) => void;
  mode: "preview" | "full";
  mapElementId: string;
  mapId: string;
  enableClustering: boolean;
  onZoomLevelChange: (zoom: number) => void;
}

const MapViewportAndMarkers: React.FC<
  MapInnerProps & { zoom: number }
> = ({
  mappableIssues,
  selectedIssueId,
  onSelectIssue,
  mode,
  mapElementId,
  mapId,
  enableClustering,
  zoom,
  onZoomLevelChange,
}) => {
  const map = useMap(mapElementId);
  const isApiLoaded = useApiIsLoaded();
  const hasFittedInitialRef = useRef(false);
  const lastSignatureRef = useRef<string>("");

  const fitMapToIssues = useCallback(
    (targetIssues: PublicMapIssue[]) => {
      if (!map || targetIssues.length === 0 || typeof google === "undefined" || !google.maps) {
        return;
      }

      if (targetIssues.length === 1) {
        const only = targetIssues[0]!;
        map.panTo({
          lat: only.location.coordinates.latitude,
          lng: only.location.coordinates.longitude,
        });
        map.setZoom(mode === "preview" ? 13 : 14);
        return;
      }

      const bounds = new google.maps.LatLngBounds();
      for (const item of targetIssues) {
        bounds.extend({
          lat: item.location.coordinates.latitude,
          lng: item.location.coordinates.longitude,
        });
      }
      map.fitBounds(bounds, mode === "preview" ? 36 : 56);
    },
    [map, mode]
  );

  // Fit bounds when issue set loads or filters change significantly (without fighting selected marker focus)
  const issueSignature = useMemo(
    () => mappableIssues.map((i) => i.id).join(","),
    [mappableIssues]
  );

  useEffect(() => {
    if (!map || !isApiLoaded || mappableIssues.length === 0) return;

    if (!hasFittedInitialRef.current || lastSignatureRef.current !== issueSignature) {
      hasFittedInitialRef.current = true;
      lastSignatureRef.current = issueSignature;
      if (!selectedIssueId) {
        fitMapToIssues(mappableIssues);
      }
    }
  }, [map, isApiLoaded, mappableIssues, issueSignature, selectedIssueId, fitMapToIssues]);

  // Pan/zoom cleanly when a marker or list item is selected
  useEffect(() => {
    if (!map || !selectedIssueId) return;
    const target = mappableIssues.find((i) => i.id === selectedIssueId);
    if (!target) return;

    map.panTo({
      lat: target.location.coordinates.latitude,
      lng: target.location.coordinates.longitude,
    });
    const currentZoom = map.getZoom();
    if (typeof currentZoom === "number" && currentZoom < 14) {
      map.setZoom(14);
    }
  }, [map, selectedIssueId, mappableIssues]);

  const handleClusterZoom = useCallback(
    (cluster: IssueMapCluster) => {
      if (!map) return;
      if (typeof google !== "undefined" && google.maps && cluster.issues.length > 1) {
        const bounds = new google.maps.LatLngBounds();
        for (const item of cluster.issues) {
          bounds.extend({
            lat: item.location.coordinates.latitude,
            lng: item.location.coordinates.longitude,
          });
        }
        const ne = bounds.getNorthEast();
        const sw = bounds.getSouthWest();
        if (ne.equals(sw)) {
          map.panTo({ lat: cluster.latitude, lng: cluster.longitude });
          map.setZoom(Math.min(17, (map.getZoom() ?? zoom) + 2));
        } else {
          map.fitBounds(bounds, 56);
        }
        return;
      }

      map.panTo({ lat: cluster.latitude, lng: cluster.longitude });
      map.setZoom(Math.min(17, (map.getZoom() ?? zoom) + 2));
    },
    [map, zoom]
  );

  const renderableItems = useMemo(() => {
    if (!enableClustering) {
      return mappableIssues.map((issue) => ({
        type: "issue" as const,
        id: issue.id,
        latitude: issue.location.coordinates.latitude,
        longitude: issue.location.coordinates.longitude,
        issue,
      }));
    }
    return clusterPublicMapIssues(mappableIssues, zoom, selectedIssueId);
  }, [mappableIssues, zoom, selectedIssueId, enableClustering]);

  if (!isApiLoaded) {
    return (
      <div className="flex h-full w-full items-center justify-center gap-2 bg-slate-100 text-xs font-medium text-slate-600">
        <LoaderCircle className="h-4 w-4 animate-spin text-blue-600" />
        <span>Loading neighbourhood map...</span>
      </div>
    );
  }

  const initialCenter = mappableIssues[0]
    ? {
        lat: mappableIssues[0].location.coordinates.latitude,
        lng: mappableIssues[0].location.coordinates.longitude,
      }
    : DEFAULT_MAP_CENTER;

  return (
    <div className="relative h-full w-full">
      <GoogleMap
        id={mapElementId}
        mapId={mapId || "janfix-neighbourhood-map"}
        defaultCenter={initialCenter}
        defaultZoom={DEFAULT_MAP_ZOOM}
        onClick={() => onSelectIssue(null)}
        onZoomChanged={(ev) => {
          const nextZoom = ev.detail?.zoom;
          if (typeof nextZoom === "number" && Number.isFinite(nextZoom)) {
            onZoomLevelChange(Math.round(nextZoom));
          }
        }}
        mapTypeControl={false}
        streetViewControl={false}
        fullscreenControl={mode === "full"}
        zoomControl={true}
        gestureHandling={mode === "preview" ? "cooperative" : "greedy"}
        className="h-full w-full"
      >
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
      </GoogleMap>

      {mode === "full" && mappableIssues.length > 0 && (
        <button
          type="button"
          onClick={() => {
            onSelectIssue(null);
            fitMapToIssues(mappableIssues);
          }}
          title="Fit map to all visible issues"
          aria-label="Reset map view to fit all visible issues"
          className="absolute top-3 left-3 z-10 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white/95 px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-sm backdrop-blur-xs hover:bg-white hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
        >
          <Maximize2 className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
          <span>Fit All</span>
        </button>
      )}
    </div>
  );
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
  const { apiKey, mapId } = getGoogleMapsConfig();
  const { hasAuthFailure, authFailureMessage, hasLoadError, loadErrorMessage } =
    useGoogleMapsStatus();
  const [zoom, setZoom] = useState<number>(DEFAULT_MAP_ZOOM);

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

  const heightClass =
    mode === "preview"
      ? "h-72 sm:h-80 lg:h-[360px]"
      : "h-[52vh] min-h-[340px] lg:h-[600px]";

  if (!apiKey || hasAuthFailure || hasLoadError) {
    const unavailableMessage = !apiKey
      ? "Google Maps API key is not configured (VITE_GOOGLE_MAPS_API_KEY)."
      : hasAuthFailure
      ? authFailureMessage || GOOGLE_MAPS_AUTH_FAILURE_NOTICE
      : loadErrorMessage || GOOGLE_MAPS_LOAD_ERROR_NOTICE;

    return (
      <div
        role="alert"
        className={`relative flex flex-col items-center justify-center rounded-xl border border-amber-200 bg-amber-50/70 p-6 text-center ${heightClass} ${className}`.trim()}
      >
        <AlertCircle className="h-8 w-8 text-amber-600 mb-2" aria-hidden="true" />
        <h3 className="text-sm font-semibold text-slate-900">
          Interactive Map Unavailable
        </h3>
        <p className="mt-1 max-w-md text-xs text-slate-600">
          {!apiKey ? (
            <>
              Google Maps API key is not configured (<code>VITE_GOOGLE_MAPS_API_KEY</code>).
            </>
          ) : (
            unavailableMessage
          )}
          {mappableIssues.length > 0
            ? ` ${mappableIssues.length} public civic ${
                mappableIssues.length === 1 ? "issue is" : "issues are"
              } still available in the issue list.`
            : ""}
        </p>
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden rounded-xl border border-slate-200 bg-slate-100 shadow-xs ${heightClass} ${className}`.trim()}
    >
      <MapViewportAndMarkers
        mappableIssues={mappableIssues}
        selectedIssueId={selectedIssueId}
        onSelectIssue={onSelectIssue}
        mode={mode}
        mapElementId={mapElementId}
        mapId={mapId}
        enableClustering={true}
        zoom={zoom}
        onZoomLevelChange={setZoom}
      />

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
            <h3 className="text-sm font-semibold text-slate-900">{emptyTitle}</h3>
            <p className="mt-1 text-xs text-slate-500">{emptyDescription}</p>
          </div>
        </div>
      )}

      {/* Selected issue preview card */}
      {showFloatingPreview && selectedIssue && (
        <div className="absolute bottom-3 left-3 right-3 z-20 sm:right-auto sm:w-80">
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
