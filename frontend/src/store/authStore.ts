import { useEffect } from "react";
import { create } from "zustand";

import type { AuthUser, ApplicationMode } from "../features/auth/types/authUser.ts";

export const LOGOUT_MARKER_STORAGE_KEY = "janfix_logged_out";

export function readLogoutMarker(): boolean {
  try {
    return typeof sessionStorage !== "undefined" && sessionStorage.getItem(LOGOUT_MARKER_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeLogoutMarker(): void {
  try {
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.setItem(LOGOUT_MARKER_STORAGE_KEY, "1");
    }
  } catch {
    // Ignore storage access errors in restricted environments
  }
}

export function clearLogoutMarker(): void {
  try {
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.removeItem(LOGOUT_MARKER_STORAGE_KEY);
    }
  } catch {
    // Ignore storage access errors in restricted environments
  }
}

export interface ClearAuthOptions {
  fromLogout?: boolean;
}

interface AuthState {
  user: AuthUser | null;
  activeMode: ApplicationMode;
  previousUserId: string | null;
  suppressPostLoginRedirect: boolean;
  setUser: (user: AuthUser) => void;
  setActiveMode: (mode: ApplicationMode) => void;
  clearAuth: (options?: ClearAuthOptions) => void;
  acknowledgeAuthenticatedSession: (userId?: string) => void;
  isAuthLoading: boolean;
  setAuthLoading: (loading: boolean) => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  activeMode: "USER",
  previousUserId: null,
  suppressPostLoginRedirect: false,
  isAuthLoading: true,
  setAuthLoading: (loading) => set({ isAuthLoading: loading }),
  setUser: (user) =>
    set({
      user,
      activeMode: user.activeMode ?? "USER",
    }),
  setActiveMode: (mode) =>
    set((state) => ({
      activeMode: mode,
      user: state.user ? { ...state.user, activeMode: mode } : null,
    })),
  clearAuth: (options) => {
    const fromLogout = Boolean(options?.fromLogout);
    if (fromLogout) {
      writeLogoutMarker();
    }
    set((state) => ({
      user: null,
      activeMode: "USER",
      previousUserId: state.user?.id ?? state.previousUserId,
      suppressPostLoginRedirect: fromLogout ? true : state.suppressPostLoginRedirect,
    }));
  },
  acknowledgeAuthenticatedSession: (userId) => {
    clearLogoutMarker();
    set((state) => ({
      suppressPostLoginRedirect: false,
      previousUserId: userId ?? state.user?.id ?? null,
    }));
  },
}));

/**
 * Clears post-logout redirect suppression once an authenticated route actually
 * renders for an authorized user.
 */
export function useAcknowledgeAuthenticatedSession(
  isAuthorized: boolean,
  userId?: string
): void {
  const acknowledge = useAuthStore((state) => state.acknowledgeAuthenticatedSession);

  useEffect(() => {
    if (isAuthorized && userId) {
      acknowledge?.(userId);
    }
  }, [isAuthorized, userId, acknowledge]);
}

// Expose store for debugging in development
declare global {
  interface Window {
    authStore: typeof useAuthStore;
  }
}

if (import.meta.env.DEV) { window.authStore = useAuthStore; }