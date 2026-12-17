import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { APIProvider } from "@vis.gl/react-google-maps";
import {
  GOOGLE_MAPS_AUTH_FAILURE_NOTICE,
  GOOGLE_MAPS_LIBRARIES,
  GOOGLE_MAPS_LOAD_ERROR_NOTICE,
  getGoogleMapsConfig,
  registerGoogleMapsAuthFailureListener,
} from "../features/issues/config/googleMaps";
import {
  GoogleMapsStatusContext,
  type GoogleMapsStatusContextValue,
} from "./googleMapsContext";

export interface GoogleMapsProviderProps {
  children: ReactNode;
}

/**
 * Centralizes Google Maps JavaScript API initialization so all map views share
 * one APIProvider instance, library set, region, API key, and auth diagnostics.
 */
export function GoogleMapsProvider({ children }: GoogleMapsProviderProps) {
  const { apiKey, region } = getGoogleMapsConfig();
  const [hasAuthFailure, setHasAuthFailure] = useState(false);
  const [hasLoadError, setHasLoadError] = useState(false);

  // Register before child APIProvider's useEffect triggers Maps script loading.
  useLayoutEffect(() => {
    if (!apiKey) {
      return;
    }
    return registerGoogleMapsAuthFailureListener(() => {
      setHasAuthFailure(true);
    });
  }, [apiKey]);

  const handleLoadError = useCallback(() => {
    console.error(
      "Google Maps JavaScript API failed to load. Check network connectivity, content blockers, or Maps configuration."
    );
    setHasLoadError(true);
  }, []);

  const statusValue = useMemo<GoogleMapsStatusContextValue>(
    () => ({
      isProviderMounted: true,
      isConfigured: Boolean(apiKey),
      hasAuthFailure,
      authFailureMessage: hasAuthFailure
        ? GOOGLE_MAPS_AUTH_FAILURE_NOTICE
        : null,
      hasLoadError,
      loadErrorMessage: hasLoadError ? GOOGLE_MAPS_LOAD_ERROR_NOTICE : null,
    }),
    [apiKey, hasAuthFailure, hasLoadError]
  );

  if (!apiKey) {
    return (
      <GoogleMapsStatusContext.Provider value={statusValue}>
        {children}
      </GoogleMapsStatusContext.Provider>
    );
  }

  return (
    <GoogleMapsStatusContext.Provider value={statusValue}>
      <APIProvider
        apiKey={apiKey}
        libraries={GOOGLE_MAPS_LIBRARIES}
        region={region}
        onError={handleLoadError}
      >
        {children}
      </APIProvider>
    </GoogleMapsStatusContext.Provider>
  );
}

export default GoogleMapsProvider;
