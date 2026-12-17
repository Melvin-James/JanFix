import React, { useEffect, useMemo } from "react";
import { MapContainer, Marker, useMap } from "react-leaflet";
import { MapPin, AlertCircle } from "lucide-react";
import { MAP_TILE_ERROR_NOTICE, getMapConfig } from "../../issues/config/mapConfig";
import { GeoapifyTileLayer } from "../../issues/components/map/GeoapifyTileLayer";
import { createMapPinIcon } from "../../issues/components/map/leafletIcons";

interface IssueLocationPreviewMapProps {
  coordinates?: {
    latitude: number;
    longitude: number;
  } | null;
  address?: string;
  className?: string;
}

const previewPinIcon = createMapPinIcon({
  backgroundColor: "#E11D48",
  borderColor: "#9F1239",
  glyphColor: "#FFFFFF",
});

function PreviewMapSync({ center }: { center: [number, number] }) {
  const map = useMap();

  useEffect(() => {
    map.setView(center, map.getZoom(), { animate: false });
  }, [map, center]);

  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      map.invalidateSize();
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [map]);

  return null;
}

export const IssueLocationPreviewMap: React.FC<IssueLocationPreviewMapProps> = ({
  coordinates,
  address,
  className = "h-48 w-full rounded-lg overflow-hidden border border-slate-200",
}) => {
  const { apiKey } = getMapConfig();
  const [hasTileError, setHasTileError] = React.useState(false);

  const lat = coordinates?.latitude;
  const lng = coordinates?.longitude;

  const center = useMemo<[number, number] | null>(() => {
    if (
      typeof lat !== "number" ||
      typeof lng !== "number" ||
      isNaN(lat) ||
      isNaN(lng) ||
      lat === 0 ||
      lng === 0
    ) {
      return null;
    }
    return [lat, lng];
  }, [lat, lng]);

  if (!apiKey || !center) {
    return (
      <div
        className={`${className} flex flex-col items-center justify-center bg-slate-50 p-4 text-center text-slate-500`}
      >
        <MapPin className="h-8 w-8 text-slate-400 mb-2" />
        <p className="text-sm font-medium text-slate-700">
          {address || "Location coordinates unavailable"}
        </p>
        {!center && (
          <p className="text-xs text-slate-400 mt-1">
            Exact map pin not recorded for this issue.
          </p>
        )}
        {center && !apiKey && (
          <p className="text-xs text-amber-600 mt-1 flex items-center gap-1">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            <span>Map preview requires VITE_GEOAPIFY_API_KEY</span>
          </p>
        )}
      </div>
    );
  }

  return (
    <div className={`${className} isolate relative`}>
      <MapContainer
        center={center}
        zoom={15}
        scrollWheelZoom={false}
        zoomControl={true}
        className="h-full w-full z-0"
      >
        <GeoapifyTileLayer
          apiKey={apiKey}
          onTileErrorChange={setHasTileError}
        />
        <PreviewMapSync center={center} />
        <Marker
          position={center}
          icon={previewPinIcon}
          interactive={false}
          keyboard={false}
          title={address || "Issue Location"}
        />
      </MapContainer>

      {hasTileError && (
        <div
          role="status"
          className="pointer-events-none absolute top-2 left-10 right-2 z-10 flex justify-center"
        >
          <span className="rounded bg-amber-50/95 px-2 py-1 text-[10px] font-medium text-amber-800 border border-amber-200 shadow-xs">
            {MAP_TILE_ERROR_NOTICE}
          </span>
        </div>
      )}
    </div>
  );
};

export default IssueLocationPreviewMap;
