import { createContext, useContext } from "react";

export interface GoogleMapsStatusContextValue {
  isProviderMounted: boolean;
  isConfigured: boolean;
  hasAuthFailure: boolean;
  authFailureMessage: string | null;
  hasLoadError: boolean;
  loadErrorMessage: string | null;
}

export const DEFAULT_GOOGLE_MAPS_STATUS: GoogleMapsStatusContextValue = {
  isProviderMounted: false,
  isConfigured: true,
  hasAuthFailure: false,
  authFailureMessage: null,
  hasLoadError: false,
  loadErrorMessage: null,
};

export const GoogleMapsStatusContext =
  createContext<GoogleMapsStatusContextValue>(DEFAULT_GOOGLE_MAPS_STATUS);

/**
 * Reads shared Google Maps initialization and authorization status.
 */
export function useGoogleMapsStatus(): GoogleMapsStatusContextValue {
  return useContext(GoogleMapsStatusContext);
}
