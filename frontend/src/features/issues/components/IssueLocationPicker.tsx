import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import type L from "leaflet";
import { MapContainer, Marker, useMap, useMapEvents } from "react-leaflet";
import {
  MapPin,
  Navigation,
  Search,
  X,
  AlertCircle,
  AlertTriangle,
  LoaderCircle,
  CheckCircle2,
} from "lucide-react";
import type { IssueLocation, Coordinates } from "../types/issue";
import {
  MAP_SEARCH_DEFAULTS,
  MAP_TILE_ERROR_NOTICE,
  getMapConfig,
} from "../config/mapConfig";
import {
  GeocodingServiceError,
  reverseGeocodeCoordinates,
  searchLocations,
  type LocationSearchResult,
} from "../services/geocodingService";
import { GeoapifyTileLayer } from "./map/GeoapifyTileLayer";
import { createMapPinIcon } from "./map/leafletIcons";

export interface IssueLocationPickerProps {
  value: IssueLocation | null;
  onChange: (location: IssueLocation | null) => void;
  onResolutionChange: (status: "resolving" | "resolved" | "idle") => void;
  error?: string;
}

const pickerPinIcon = createMapPinIcon({
  backgroundColor: "#2563eb",
  borderColor: "#1d4ed8",
  glyphColor: "#ffffff",
  scale: 1.1,
});

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException
    ? err.name === "AbortError"
    : typeof err === "object" &&
        err !== null &&
        "name" in err &&
        (err as { name?: string }).name === "AbortError";
}

interface PickerMapControllerProps {
  onMapClick: (lat: number, lng: number) => void;
  onMapReady: (map: L.Map | null) => void;
}

function PickerMapController({
  onMapClick,
  onMapReady,
}: PickerMapControllerProps) {
  const map = useMap();

  useEffect(() => {
    onMapReady(map);
    const rafId = window.requestAnimationFrame(() => {
      map.invalidateSize();
    });
    return () => {
      window.cancelAnimationFrame(rafId);
      onMapReady(null);
    };
  }, [map, onMapReady]);

  useMapEvents({
    click: (e) => {
      onMapClick(e.latlng.lat, e.latlng.lng);
    },
  });

  return null;
}

function LocationPickerInternal({
  value,
  onChange,
  onResolutionChange,
  error,
  apiKey,
  defaultCenter,
  defaultZoom,
}: IssueLocationPickerProps & {
  apiKey: string;
  defaultCenter: { lat: number; lng: number };
  defaultZoom: number;
}) {
  const mapRef = useRef<L.Map | null>(null);
  const handleMapReady = useCallback((map: L.Map | null) => {
    mapRef.current = map;
  }, []);

  const [searchQuery, setSearchQuery] = useState(value?.address ?? "");
  const [isConfirmed, setIsConfirmed] = useState(Boolean(value));
  const [prevValue, setPrevValue] = useState(value);
  if (value !== prevValue) {
    setPrevValue(value);
    if (value) {
      setSearchQuery(value.address);
      setIsConfirmed(true);
    }
  }

  const [suggestions, setSuggestions] = useState<LocationSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [activeSuggestionIndex, setActiveSuggestionIndex] = useState(-1);

  const [isDetectingGps, setIsDetectingGps] = useState(false);
  const [isGeocoding, setIsGeocoding] = useState(false);
  const [hasTileError, setHasTileError] = useState(false);
  const [statusNotice, setStatusNotice] = useState<{
    type: "warning" | "error" | "info";
    message: string;
  } | null>(null);

  const geocodeSeqRef = useRef(0);
  const searchSeqRef = useRef(0);
  const geocodeAbortRef = useRef<AbortController | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);
  const searchDebounceRef = useRef<number | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  // Cancel any pending network or timer activity on unmount
  useEffect(() => {
    return () => {
      if (searchDebounceRef.current) {
        window.clearTimeout(searchDebounceRef.current);
      }
      geocodeAbortRef.current?.abort();
      searchAbortRef.current?.abort();
    };
  }, []);

  const cancelPendingReverseGeocode = useCallback(() => {
    geocodeAbortRef.current?.abort();
    geocodeAbortRef.current = null;
    geocodeSeqRef.current += 1;
    setIsGeocoding(false);
  }, []);

  /**
   * Reverse geocodes coordinates and dispatches updated location.
   * Aborts older in-flight requests and discards stale responses via sequence counter.
   */
  const handleCoordinateSelection = useCallback(
    async (
      lat: number,
      lng: number,
      source: "map_click" | "map_drag" | "gps"
    ) => {
      geocodeAbortRef.current?.abort();
      const controller = new AbortController();
      geocodeAbortRef.current = controller;

      const currentSeq = ++geocodeSeqRef.current;
      setIsGeocoding(true);
      onResolutionChange("resolving");
      setStatusNotice(null);

      const coords: Coordinates = { latitude: lat, longitude: lng };
      const fallbackAddress = `Coordinates: ${lat.toFixed(6)}, ${lng.toFixed(
        6
      )}`;

      // Immediately register confirmed coordinates with fallback text
      setSearchQuery(fallbackAddress);
      setIsConfirmed(true);
      setIsDropdownOpen(false);

      const tentativeLocation: IssueLocation = {
        address: fallbackAddress,
        coordinates: coords,
      };
      onChange(tentativeLocation);

      // Center map cleanly on non-drag selection
      if (source !== "map_drag" && mapRef.current) {
        const nextZoom =
          source === "gps"
            ? Math.max(mapRef.current.getZoom(), 16)
            : mapRef.current.getZoom();
        mapRef.current.setView([lat, lng], nextZoom, { animate: true });
      }

      try {
        const resolved = await reverseGeocodeCoordinates(lat, lng, {
          signal: controller.signal,
        });

        if (currentSeq !== geocodeSeqRef.current) {
          return;
        }

        if (resolved) {
          setSearchQuery(resolved.address);
          onChange(resolved);
        } else {
          setStatusNotice({
            type: "info",
            message:
              "Coordinates selected, but no street address was resolved for this point.",
          });
        }
        onResolutionChange("resolved");
      } catch (err: unknown) {
        if (isAbortError(err) || currentSeq !== geocodeSeqRef.current) {
          return;
        }
        const noticeMessage =
          err instanceof GeocodingServiceError &&
          (err.code === "QUOTA_EXCEEDED" || err.code === "AUTH_ERROR")
            ? err.message
            : "Coordinates recorded, but street address lookup could not be completed.";
        setStatusNotice({
          type: err instanceof GeocodingServiceError && err.code === "QUOTA_EXCEEDED"
            ? "warning"
            : "info",
          message: noticeMessage,
        });
        onResolutionChange("resolved");
      } finally {
        if (currentSeq === geocodeSeqRef.current) {
          setIsGeocoding(false);
        }
      }
    },
    [onChange, onResolutionChange]
  );

  /**
   * Executes Geoapify location search with cancellation, minimum length, and quota guards.
   */
  const fetchSuggestions = useCallback(async (text: string) => {
    const trimmed = text.trim();
    if (trimmed.length < MAP_SEARCH_DEFAULTS.minQueryLength) {
      setSuggestions([]);
      setIsDropdownOpen(false);
      setIsSearching(false);
      return;
    }

    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;
    const seq = ++searchSeqRef.current;

    try {
      setIsSearching(true);
      setIsDropdownOpen(true);

      const items = await searchLocations(trimmed, {
        signal: controller.signal,
      });

      if (seq !== searchSeqRef.current) {
        return;
      }

      setSuggestions(items);
      setIsDropdownOpen(true);
      setActiveSuggestionIndex(-1);
    } catch (err: unknown) {
      if (isAbortError(err) || seq !== searchSeqRef.current) {
        return;
      }
      const message =
        err instanceof GeocodingServiceError
          ? err.message
          : "Search suggestions are temporarily unavailable. You can select your location directly on the map or use GPS.";
      setStatusNotice({
        type:
          err instanceof GeocodingServiceError &&
          (err.code === "QUOTA_EXCEEDED" || err.code === "AUTH_ERROR")
            ? "warning"
            : "info",
        message,
      });
      setSuggestions([]);
      setIsDropdownOpen(false);
    } finally {
      if (seq === searchSeqRef.current) {
        setIsSearching(false);
      }
    }
  }, []);

  const triggerManualSearch = useCallback(() => {
    if (searchDebounceRef.current) {
      window.clearTimeout(searchDebounceRef.current);
      searchDebounceRef.current = null;
    }
    const trimmed = searchQuery.trim();
    if (trimmed.length < MAP_SEARCH_DEFAULTS.minQueryLength) {
      setStatusNotice({
        type: "info",
        message: `Please enter at least ${MAP_SEARCH_DEFAULTS.minQueryLength} characters to search.`,
      });
      return;
    }
    setStatusNotice(null);
    void fetchSuggestions(trimmed);
  }, [searchQuery, fetchSuggestions]);

  /**
   * Handles user typing in search input:
   * Invalidates confirmed location selection immediately to prevent discrepancy.
   */
  const handleSearchInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const text = e.target.value;
    setSearchQuery(text);

    cancelPendingReverseGeocode();
    setIsConfirmed(false);
    onChange(null);
    onResolutionChange("idle");

    if (searchDebounceRef.current) {
      window.clearTimeout(searchDebounceRef.current);
      searchDebounceRef.current = null;
    }
    searchAbortRef.current?.abort();

    const trimmed = text.trim();
    if (trimmed.length >= MAP_SEARCH_DEFAULTS.minQueryLength) {
      searchDebounceRef.current = window.setTimeout(() => {
        void fetchSuggestions(trimmed);
      }, MAP_SEARCH_DEFAULTS.debounceMs);
    } else {
      setSuggestions([]);
      setIsDropdownOpen(false);
      setIsSearching(false);
    }
  };

  /**
   * Applies selected search result directly without making an extra reverse geocode call.
   */
  const handleSelectSuggestion = (item: LocationSearchResult) => {
    if (searchDebounceRef.current) {
      window.clearTimeout(searchDebounceRef.current);
      searchDebounceRef.current = null;
    }
    searchAbortRef.current?.abort();
    cancelPendingReverseGeocode();

    setIsDropdownOpen(false);
    setStatusNotice(null);
    setSearchQuery(item.location.address);
    setIsConfirmed(true);
    onChange(item.location);
    onResolutionChange("resolved");

    mapRef.current?.setView(
      [item.location.coordinates.latitude, item.location.coordinates.longitude],
      16,
      { animate: true }
    );
  };

  /**
   * Handles browser Geolocation API detection.
   */
  const handleDetectCurrentLocation = () => {
    if (!navigator.geolocation) {
      setStatusNotice({
        type: "error",
        message: "Geolocation is not supported by your browser.",
      });
      return;
    }

    setStatusNotice(null);
    setIsDetectingGps(true);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setIsDetectingGps(false);
        const { latitude, longitude, accuracy } = pos.coords;

        void handleCoordinateSelection(latitude, longitude, "gps").then(() => {
          if (accuracy > 100) {
            setStatusNotice({
              type: "warning",
              message: `Current GPS accuracy is ~${Math.round(
                accuracy
              )} meters. Please refine your position on the map if needed.`,
            });
          }
        });
      },
      (err) => {
        setIsDetectingGps(false);
        switch (err.code) {
          case err.PERMISSION_DENIED:
            setStatusNotice({
              type: "error",
              message:
                "Location permission was denied. Please search or pick your position on the map.",
            });
            break;
          case err.POSITION_UNAVAILABLE:
            setStatusNotice({
              type: "error",
              message:
                "Location position is unavailable. Please click on the map to select.",
            });
            break;
          case err.TIMEOUT:
            setStatusNotice({
              type: "error",
              message:
                "Location request timed out. Please try again or click on the map.",
            });
            break;
          default:
            setStatusNotice({
              type: "error",
              message:
                "Unable to retrieve current location. Please choose on the map.",
            });
            break;
        }
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
    );
  };

  const handleMapClick = useCallback(
    (lat: number, lng: number) => {
      void handleCoordinateSelection(lat, lng, "map_click");
    },
    [handleCoordinateSelection]
  );

  const markerEventHandlers = useMemo(
    () => ({
      dragend: (e: L.DragEndEvent) => {
        const marker = e.target as L.Marker;
        const latLng = marker.getLatLng();
        void handleCoordinateSelection(latLng.lat, latLng.lng, "map_drag");
      },
    }),
    [handleCoordinateSelection]
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (
        isDropdownOpen &&
        activeSuggestionIndex >= 0 &&
        activeSuggestionIndex < suggestions.length
      ) {
        const selected = suggestions[activeSuggestionIndex];
        if (selected) {
          handleSelectSuggestion(selected);
        }
      } else {
        triggerManualSearch();
      }
      return;
    }

    if (!isDropdownOpen || suggestions.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveSuggestionIndex((prev) =>
        prev < suggestions.length - 1 ? prev + 1 : 0
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveSuggestionIndex((prev) =>
        prev > 0 ? prev - 1 : suggestions.length - 1
      );
    } else if (e.key === "Escape") {
      setIsDropdownOpen(false);
    }
  };

  const selectedLat = value?.coordinates?.latitude;
  const selectedLng = value?.coordinates?.longitude;

  const selectedCoordinates = useMemo<[number, number] | null>(() => {
    if (typeof selectedLat !== "number" || typeof selectedLng !== "number") {
      return null;
    }
    return [selectedLat, selectedLng];
  }, [selectedLat, selectedLng]);

  const [initialCenter] = useState<[number, number]>(
    () => selectedCoordinates ?? [defaultCenter.lat, defaultCenter.lng]
  );
  const [initialZoom] = useState<number>(() =>
    selectedCoordinates ? 16 : defaultZoom
  );

  return (
    <div className="space-y-3">
      {/* Label and GPS Detection Bar */}
      <div className="flex items-center justify-between">
        <label className="block text-sm font-semibold text-slate-900">
          Location & Landmark <span className="text-red-500">*</span>
        </label>
        <button
          type="button"
          onClick={handleDetectCurrentLocation}
          disabled={isDetectingGps}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 shadow-xs hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
        >
          {isDetectingGps ? (
            <LoaderCircle size={13} className="animate-spin text-blue-600" />
          ) : (
            <Navigation size={13} className="text-blue-600" />
          )}
          {isDetectingGps ? "Detecting GPS..." : "Detect My Location"}
        </button>
      </div>

      {/* Location Search Input + Search Button */}
      <div className="relative" ref={dropdownRef}>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search
              size={16}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              type="text"
              placeholder="Search for an address, locality, or landmark in India..."
              value={searchQuery}
              onChange={handleSearchInputChange}
              onKeyDown={handleKeyDown}
              onFocus={() => {
                if (suggestions.length > 0 && !isConfirmed) {
                  setIsDropdownOpen(true);
                }
              }}
              aria-label="Search issue location"
              className="w-full rounded-md border border-slate-300 bg-white py-2 pl-9 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  if (searchDebounceRef.current) {
                    window.clearTimeout(searchDebounceRef.current);
                    searchDebounceRef.current = null;
                  }
                  searchAbortRef.current?.abort();
                  cancelPendingReverseGeocode();
                  setSearchQuery("");
                  setSuggestions([]);
                  setIsDropdownOpen(false);
                  setIsSearching(false);
                  setIsConfirmed(false);
                  setStatusNotice(null);
                  onChange(null);
                  onResolutionChange("idle");
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                title="Clear search"
                aria-label="Clear location search"
              >
                <X size={15} />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={triggerManualSearch}
            disabled={isSearching}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60 cursor-pointer"
          >
            {isSearching ? (
              <LoaderCircle size={14} className="animate-spin text-blue-600" />
            ) : (
              <Search size={14} className="text-slate-600" />
            )}
            <span>Search</span>
          </button>
        </div>

        {/* Search Suggestions Dropdown */}
        {isDropdownOpen && (
          <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-60 overflow-y-auto rounded-md border border-slate-200 bg-white shadow-lg">
            {isSearching && (
              <div className="flex items-center gap-2 px-3.5 py-2.5 text-xs text-slate-500">
                <LoaderCircle size={14} className="animate-spin text-blue-600" />
                <span>Searching places...</span>
              </div>
            )}
            {!isSearching && suggestions.length === 0 && (
              <div className="px-3.5 py-2.5 text-xs text-slate-500">
                No matching places found in India.
              </div>
            )}
            {!isSearching &&
              suggestions.map((item, index) => {
                const isActive = index === activeSuggestionIndex;
                return (
                  <button
                    key={item.placeId + index}
                    type="button"
                    onClick={() => handleSelectSuggestion(item)}
                    className={`flex w-full items-start gap-2.5 px-3 py-2 text-left text-xs transition-colors border-b border-slate-100 last:border-b-0 cursor-pointer ${
                      isActive ? "bg-blue-50" : "hover:bg-slate-50"
                    }`}
                  >
                    <MapPin
                      size={14}
                      className="mt-0.5 shrink-0 text-blue-600"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-slate-800 truncate">
                        {item.mainText}
                      </p>
                      {item.secondaryText && (
                        <p className="text-slate-500 truncate text-[11px]">
                          {item.secondaryText}
                        </p>
                      )}
                    </div>
                  </button>
                );
              })}
          </div>
        )}
      </div>

      {/* Unconfirmed Query Notice */}
      {!isConfirmed && searchQuery.trim().length > 0 && (
        <p className="text-xs text-amber-600 flex items-center gap-1">
          <AlertCircle size={12} className="shrink-0" />
          <span>
            Location unconfirmed — please select a suggestion or click the map
            to set coordinates.
          </span>
        </p>
      )}

      {/* Interactive Leaflet Map */}
      <div className="relative isolate h-64 sm:h-72 w-full overflow-hidden rounded-lg border border-slate-300 shadow-inner bg-slate-100">
        <MapContainer
          id="issue-location-map"
          center={initialCenter}
          zoom={initialZoom}
          scrollWheelZoom={true}
          zoomControl={true}
          className="h-full w-full z-0"
        >
          <GeoapifyTileLayer
            apiKey={apiKey}
            onTileErrorChange={setHasTileError}
          />
          <PickerMapController
            onMapClick={handleMapClick}
            onMapReady={handleMapReady}
          />
          {selectedCoordinates && (
            <Marker
              position={selectedCoordinates}
              icon={pickerPinIcon}
              draggable={true}
              eventHandlers={markerEventHandlers}
              title="Drag to refine issue location"
            />
          )}
        </MapContainer>

        {/* Map interaction tip badge */}
        <div className="pointer-events-none absolute bottom-6 left-2 right-2 z-10 flex justify-center">
          <span className="rounded-full bg-slate-900/80 px-3 py-1 text-[11px] font-medium text-white shadow-xs backdrop-blur-xs">
            {selectedCoordinates
              ? "Drag pin or click map to refine location"
              : "Click anywhere on the map to pin issue location"}
          </span>
        </div>

        {/* Geocoding indicator */}
        {isGeocoding && (
          <div className="pointer-events-none absolute top-2 right-2 z-10 flex items-center gap-1.5 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-medium text-slate-700 shadow-md backdrop-blur">
            <LoaderCircle size={12} className="animate-spin text-blue-600" />
            <span>Resolving address...</span>
          </div>
        )}
      </div>

      {/* Confirmed Location Details Card */}
      {isConfirmed && value?.coordinates && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 text-xs text-slate-700">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              <CheckCircle2
                size={16}
                className="mt-0.5 shrink-0 text-emerald-600"
              />
              <div className="space-y-0.5">
                <span className="font-semibold text-slate-900">
                  Confirmed Location:
                </span>
                <p className="text-slate-800 break-words leading-relaxed">
                  {value.address}
                </p>
                {(value.locality ||
                  value.city ||
                  value.state ||
                  value.postalCode) && (
                  <p className="text-slate-500 text-[11px]">
                    {[
                      value.locality,
                      value.city,
                      value.state,
                      value.postalCode,
                    ]
                      .filter(Boolean)
                      .join(", ")}
                  </p>
                )}
              </div>
            </div>
            <span className="shrink-0 rounded bg-emerald-100 px-2 py-0.5 font-mono text-[11px] font-medium text-emerald-800">
              {value.coordinates.latitude.toFixed(4)},{" "}
              {value.coordinates.longitude.toFixed(4)}
            </span>
          </div>
        </div>
      )}

      {/* Warnings & Notices */}
      {hasTileError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800"
        >
          <AlertTriangle
            size={14}
            className="mt-0.5 shrink-0 text-amber-600"
          />
          <span>{MAP_TILE_ERROR_NOTICE}</span>
        </div>
      )}

      {statusNotice && (
        <div
          role={statusNotice.type === "error" ? "alert" : "status"}
          className={`flex items-start gap-2 rounded-md p-2.5 text-xs ${
            statusNotice.type === "error"
              ? "border border-red-200 bg-red-50 text-red-800"
              : statusNotice.type === "warning"
              ? "border border-amber-200 bg-amber-50 text-amber-800"
              : "border border-blue-200 bg-blue-50 text-blue-800"
          }`}
        >
          {statusNotice.type === "error" && (
            <AlertCircle size={14} className="mt-0.5 shrink-0 text-red-600" />
          )}
          {statusNotice.type === "warning" && (
            <AlertTriangle
              size={14}
              className="mt-0.5 shrink-0 text-amber-600"
            />
          )}
          {statusNotice.type === "info" && (
            <AlertCircle size={14} className="mt-0.5 shrink-0 text-blue-600" />
          )}
          <span>{statusNotice.message}</span>
        </div>
      )}

      {/* Prop Error display */}
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}

/**
 * Public IssueLocationPicker component backed by React Leaflet and Geoapify.
 */
export function IssueLocationPicker(props: IssueLocationPickerProps) {
  const { apiKey, defaultCenter, defaultZoom } = getMapConfig();

  if (!apiKey) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800 flex items-center gap-2">
        <AlertCircle size={15} className="shrink-0 text-red-600" />
        <span>
          Geoapify API key is not configured. Please set{" "}
          <code>VITE_GEOAPIFY_API_KEY</code> in your environment.
        </span>
      </div>
    );
  }

  return (
    <LocationPickerInternal
      {...props}
      apiKey={apiKey}
      defaultCenter={defaultCenter}
      defaultZoom={defaultZoom}
    />
  );
}

export default IssueLocationPicker;
