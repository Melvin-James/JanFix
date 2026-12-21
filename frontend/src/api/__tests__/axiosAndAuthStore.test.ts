import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { AxiosAdapter, InternalAxiosRequestConfig } from "axios";
import axiosInstance from "../axios";
import { useAuthStore, LOGOUT_MARKER_STORAGE_KEY } from "../../store/authStore";
import { useProviderOnboardingStore } from "../../features/provider/store/providerOnboardingStore";
import type { AuthUser } from "../../features/auth/types/authUser";

const sampleUser: AuthUser = {
  id: "u-1",
  fullName: "Asha Citizen",
  email: "asha@janfix.test",
  roles: ["USER"],
  isVerified: true,
  activeMode: "USER",
};

describe("useAuthStore & Logout Marker", () => {
  beforeEach(() => {
    sessionStorage.clear();
    useAuthStore.setState({
      user: null,
      activeMode: "USER",
      previousUserId: null,
      suppressPostLoginRedirect: false,
      isAuthLoading: true,
    });
  });

  it("tracks user, activeMode, clearAuth(fromLogout), and acknowledgeAuthenticatedSession", () => {
    const store = useAuthStore.getState();
    store.setUser(sampleUser);
    expect(useAuthStore.getState().user?.id).toBe("u-1");
    expect(useAuthStore.getState().activeMode).toBe("USER");

    store.setActiveMode("SERVICE_PROVIDER");
    expect(useAuthStore.getState().user?.activeMode).toBe("SERVICE_PROVIDER");

    store.clearAuth({ fromLogout: true });
    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().previousUserId).toBe("u-1");
    expect(useAuthStore.getState().suppressPostLoginRedirect).toBe(true);
    expect(sessionStorage.getItem(LOGOUT_MARKER_STORAGE_KEY)).toBe("1");

    store.acknowledgeAuthenticatedSession("u-1");
    expect(useAuthStore.getState().suppressPostLoginRedirect).toBe(false);
    expect(sessionStorage.getItem(LOGOUT_MARKER_STORAGE_KEY)).toBeNull();
  });
});

describe("axiosInstance Interceptors (401 Refresh Queue & 403 Blocked Account)", () => {
  const originalAdapter = axiosInstance.defaults.adapter;

  beforeEach(() => {
    sessionStorage.clear();
    useAuthStore.setState({
      user: sampleUser,
      activeMode: "USER",
      previousUserId: null,
      suppressPostLoginRedirect: false,
      isAuthLoading: false,
    });
    useProviderOnboardingStore.getState().updateDraft({ providerName: "Temp" });
  });

  afterEach(() => {
    axiosInstance.defaults.adapter = originalAdapter;
    vi.restoreAllMocks();
  });

  it("queues concurrent 401 requests behind a single /auth/refresh-token call and retries them", async () => {
    let refreshCalls = 0;
    let protectedAttempts = 0;

    const mockAdapter: AxiosAdapter = async (config: InternalAxiosRequestConfig) => {
      if (config.url?.includes("/auth/refresh-token")) {
        refreshCalls += 1;
        return {
          data: { data: { user: sampleUser } },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      }

      protectedAttempts += 1;
      if (protectedAttempts <= 2) {
        const err = new Error("Unauthorized") as Error & {
          config: InternalAxiosRequestConfig;
          response: { status: number; data: { message: string } };
          isAxiosError: boolean;
        };
        err.isAxiosError = true;
        err.config = config;
        err.response = { status: 401, data: { message: "Token expired" } };
        throw err;
      }

      return {
        data: { ok: true, url: config.url },
        status: 200,
        statusText: "OK",
        headers: {},
        config,
      };
    };

    axiosInstance.defaults.adapter = mockAdapter;

    const [r1, r2] = await Promise.all([
      axiosInstance.get("/issues/1"),
      axiosInstance.get("/issues/2"),
    ]);

    expect(refreshCalls).toBe(1);
    expect(r1.data.ok).toBe(true);
    expect(r2.data.ok).toBe(true);
  });

  it("clears auth and rejects queued requests when /auth/refresh-token fails", async () => {
    const mockAdapter: AxiosAdapter = async (config: InternalAxiosRequestConfig) => {
      const err = new Error("Auth Error") as Error & {
        config: InternalAxiosRequestConfig;
        response: { status: number; data: { message: string } };
        isAxiosError: boolean;
      };
      err.isAxiosError = true;
      err.config = config;
      err.response = { status: 401, data: { message: "Invalid refresh" } };
      throw err;
    };

    axiosInstance.defaults.adapter = mockAdapter;

    await expect(axiosInstance.get("/issues/my-reports")).rejects.toThrow("Auth Error");
    expect(useAuthStore.getState().user).toBeNull();
  });

  it("clears draft/auth and redirects to /login on 403 blocked account error", async () => {
    const replaceSpy = vi.fn();
    Object.defineProperty(window, "location", {
      writable: true,
      value: { ...window.location, replace: replaceSpy },
    });

    const mockAdapter: AxiosAdapter = async (config: InternalAxiosRequestConfig) => {
      const err = new Error("Blocked") as Error & {
        config: InternalAxiosRequestConfig;
        response: { status: number; data: { message: string } };
        isAxiosError: boolean;
      };
      err.isAxiosError = true;
      err.config = config;
      err.response = {
        status: 403,
        data: { message: "Your account has been blocked. Please contact support." },
      };
      throw err;
    };

    axiosInstance.defaults.adapter = mockAdapter;

    await expect(axiosInstance.get("/issues")).rejects.toThrow("Blocked");
    expect(useAuthStore.getState().user).toBeNull();
    expect(useProviderOnboardingStore.getState().draft.providerName).toBeUndefined();
    expect(replaceSpy).toHaveBeenCalledWith("/login");
  });
});
