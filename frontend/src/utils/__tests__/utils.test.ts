import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  hasRole,
  getDefaultLandingRoute,
  sanitizeReturnPath,
  resolvePostLoginTarget,
  performSessionLogout,
} from "../auth";
import { formatPaiseToINR } from "../currency";
import {
  formatRelativeTime,
  toDateInputValue,
  formatDateOnly,
  formatScheduledDateTime,
  formatTimeRemaining,
  parseKolkataScheduleMs,
  resolveScheduledCompletionMs,
  isCompletionEligible,
} from "../date";
import { useAuthStore, LOGOUT_MARKER_STORAGE_KEY } from "../../store/authStore";
import { useProviderOnboardingStore } from "../../features/provider/store/providerOnboardingStore";
import type { AuthUser } from "../../features/auth/types/authUser";

const baseCitizen: AuthUser = {
  id: "u-1",
  fullName: "Asha",
  email: "asha@janfix.test",
  roles: ["USER"],
  isVerified: true,
  activeMode: "USER",
};

describe("Frontend Auth Routing & Logout Utilities", () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  it("computes default landing routes by role, mode, and provider activation state", () => {
    expect(hasRole(baseCitizen, "USER")).toBe(true);
    expect(getDefaultLandingRoute(baseCitizen)).toBe("/home");
    expect(getDefaultLandingRoute({ ...baseCitizen, roles: ["ADMIN"] })).toBe("/admin");

    const unactivatedProvider: AuthUser = {
      ...baseCitizen,
      roles: ["USER", "SERVICE_PROVIDER"],
      activeMode: "SERVICE_PROVIDER",
      providerAccess: { isApproved: true, isActivated: false },
    };
    expect(getDefaultLandingRoute(unactivatedProvider)).toBe("/provider/activation");

    const activatedProvider: AuthUser = {
      ...unactivatedProvider,
      providerAccess: { isApproved: true, isActivated: true, hasPayoutDetails: true },
    };
    expect(getDefaultLandingRoute(activatedProvider)).toBe("/provider/dashboard");
  });

  it("sanitizes open redirects, auth routes, and cross-role/cross-user post-login redirects", () => {
    expect(sanitizeReturnPath({ from: "//evil.com" })).toBeNull();
    expect(sanitizeReturnPath({ from: "https://evil.com" })).toBeNull();
    expect(sanitizeReturnPath({ from: "/login" })).toBeNull();
    expect(sanitizeReturnPath({ from: { pathname: "/issues/123", search: "?tab=funds" } })).toBe(
      "/issues/123?tab=funds"
    );

    expect(
      resolvePostLoginTarget({
        user: baseCitizen,
        locationState: { from: "/issues/123" },
        previousUserId: "u-1",
      })
    ).toBe("/issues/123");

    // Different user ignores previous return path
    expect(
      resolvePostLoginTarget({
        user: baseCitizen,
        locationState: { from: "/issues/123" },
        previousUserId: "u-other",
      })
    ).toBe("/home");

    // Admin/provider return paths are never used by citizen login
    expect(
      resolvePostLoginTarget({
        user: baseCitizen,
        locationState: { from: "/admin/users" },
      })
    ).toBe("/home");
  });

  it("performSessionLogout clears onboarding draft, pending OTP email, auth state, and navigates to /login", async () => {
    sessionStorage.setItem("pending_otp_email", "asha@janfix.test");
    useProviderOnboardingStore.getState().updateDraft({ providerName: "Draft Name" });

    const logoutRequest = vi.fn().mockRejectedValueOnce(new Error("Network offline"));
    const clearAuth = vi.fn();
    const navigate = vi.fn();

    await performSessionLogout({ logoutRequest, clearAuth, navigate });

    expect(sessionStorage.getItem("pending_otp_email")).toBeNull();
    expect(useProviderOnboardingStore.getState().draft.providerName).toBeUndefined();
    expect(clearAuth).toHaveBeenCalledWith({ fromLogout: true });
    expect(navigate).toHaveBeenCalledWith("/login", { replace: true, state: null });
    expect(useAuthStore.getState().user).toBeNull();
    expect(sessionStorage.getItem(LOGOUT_MARKER_STORAGE_KEY)).toBeNull();
  });
});

describe("Currency & Date/Schedule Formatting Utilities", () => {
  it("formats paise to INR with Indian grouping and negative signs", () => {
    expect(formatPaiseToINR(0)).toBe("₹0");
    expect(formatPaiseToINR(12500000)).toBe("₹1,25,000");
    expect(formatPaiseToINR(12550)).toBe("₹125.50");
    expect(formatPaiseToINR(125550)).toBe("₹1,255.50");
    expect(formatPaiseToINR(500, { alwaysShowDecimals: true })).toBe("₹5.00");
    expect(formatPaiseToINR(-105)).toBe("-₹1.05");
  });

  it("formats dates, relative times, and Kolkata schedule completion eligibility", () => {
    expect(formatRelativeTime(new Date(Date.now() - 15_000))).toBe("Just now");
    expect(formatRelativeTime(new Date(Date.now() - 5 * 60_000))).toBe("5 minutes ago");
    expect(formatRelativeTime(new Date(Date.now() - 3 * 3_600_000))).toBe("3 hours ago");
    expect(toDateInputValue("2026-10-15T00:00:00.000Z")).toBe("2026-10-15");
    expect(formatDateOnly("2026-10-15")).toContain("2026");
    expect(formatScheduledDateTime(null)).toBe("—");
    expect(formatScheduledDateTime("2026-10-15T04:00:00.000Z")).toContain("IST");

    const future = formatTimeRemaining("2026-10-15T12:00:00.000Z", new Date("2026-10-15T10:00:00.000Z").getTime());
    expect(future.isPast).toBe(false);
    expect(future.label).toBe("Starts in 2h 0m");

    const ms = parseKolkataScheduleMs("2026-10-15", "16:30");
    expect(ms).toBe(Date.parse("2026-10-15T11:00:00.000Z"));
    expect(parseKolkataScheduleMs("2026-02-30", "10:00")).toBeNull();

    const issue = {
      status: "PLANNED",
      executionDetails: {
        executionStatus: "ONGOING",
        actualStartedAt: "2026-10-15T03:30:00.000Z",
        activeSchedule: {
          scheduledDate: "2026-10-15",
          executionRoadmap: [{ endTime: "16:30", order: 0 }],
        },
      },
    };

    expect(resolveScheduledCompletionMs(issue)).toBe(Date.parse("2026-10-15T11:00:00.000Z"));
    expect(isCompletionEligible(issue, Date.parse("2026-10-15T10:59:59.000Z"))).toBe(false);
    expect(isCompletionEligible(issue, Date.parse("2026-10-15T11:00:00.000Z"))).toBe(true);
  });
});
