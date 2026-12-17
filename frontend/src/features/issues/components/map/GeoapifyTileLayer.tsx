import { useMemo, useRef } from "react";
import { TileLayer } from "react-leaflet";
import {
  GEOAPIFY_TILE_ATTRIBUTION,
  GEOAPIFY_TILE_MAX_ZOOM,
  getGeoapifyTileUrl,
} from "../../config/mapConfig";

export interface GeoapifyTileLayerProps {
  apiKey: string;
  onTileErrorChange?: (hasError: boolean) => void;
}

/**
 * Reusable Geoapify OSM Bright tile layer with required Geoapify,
 * OpenStreetMap, and OpenMapTiles attribution plus safe error detection.
 */
export function GeoapifyTileLayer({
  apiKey,
  onTileErrorChange,
}: GeoapifyTileLayerProps) {
  const consecutiveErrorsRef = useRef(0);
  const url = useMemo(() => getGeoapifyTileUrl(apiKey), [apiKey]);

  const eventHandlers = useMemo(
    () => ({
      tileload: () => {
        if (consecutiveErrorsRef.current > 0) {
          consecutiveErrorsRef.current = 0;
          onTileErrorChange?.(false);
        }
      },
      tileerror: () => {
        consecutiveErrorsRef.current += 1;
        if (consecutiveErrorsRef.current >= 2) {
          onTileErrorChange?.(true);
        }
      },
    }),
    [onTileErrorChange]
  );

  return (
    <TileLayer
      url={url}
      attribution={GEOAPIFY_TILE_ATTRIBUTION}
      maxZoom={GEOAPIFY_TILE_MAX_ZOOM}
      eventHandlers={eventHandlers}
    />
  );
}

export default GeoapifyTileLayer;
