import type { NavigateFunction } from "react-router-dom";
import type { AuthUser } from "../features/auth/types/authUser";
import { useProviderOnboardingStore } from "../features/provider/store/providerOnboardingStore";
import { readLogoutMarker, type ClearAuthOptions } from "../store/authStore";
import type { UserRole } from "../types/user";

const PUBLIC_AUTH_ROUTES = new Set([
    "/login",
    "/register",
    "/forgot-password",
    "/verify-otp",
    "/verify-reset-otp",
    "/reset-password",
]);

export const hasRole = (
    user: AuthUser,
    role: UserRole
): boolean => {
    return user.roles.includes(role);
};

export const getDefaultLandingRoute = (user: AuthUser): string => {
    if (hasRole(user, "ADMIN")) {
        return "/admin";
    }

    if (user.activeMode === "SERVICE_PROVIDER") {
        const isApproved =
            Boolean(user.providerAccess?.isApproved) ||
            user.providerProfile?.status?.applicationStatus === "APPROVED";

        if (isApproved) {
            const hasPayoutDetails = Boolean(
                user.providerAccess?.hasPayoutDetails ||
                (user.providerProfile?.payoutDetails?.accountHolderName &&
                    user.providerProfile?.payoutDetails?.upiId)
            );
            const isActivated =
                Boolean(user.providerAccess?.isActivated) ||
                (user.providerProfile?.status?.providerStatus === "ACTIVE" && hasPayoutDetails);

            return isActivated ? "/provider/dashboard" : "/provider/activation";
        }
    }

    return "/home";
};

export const sanitizeReturnPath = (locationState: unknown): string | null => {
    const state = locationState as
        | { from?: { pathname?: string; search?: string } | string }
        | null
        | undefined;

    if (!state?.from) {
        return null;
    }

    const rawPath =
        typeof state.from === "string"
            ? state.from
            : state.from.pathname
              ? `${state.from.pathname}${state.from.search || ""}`
              : null;

    if (!rawPath || !rawPath.startsWith("/") || rawPath.startsWith("//")) {
        return null;
    }

    const pathnameOnly = rawPath.split("?")[0]?.split("#")[0] || rawPath;
    if (PUBLIC_AUTH_ROUTES.has(pathnameOnly)) {
        return null;
    }

    return rawPath;
};

export const resolvePostLoginTarget = (params: {
    user: AuthUser;
    locationState: unknown;
    suppressRedirect?: boolean;
    previousUserId?: string | null;
}): string => {
    const { user, locationState, suppressRedirect = false, previousUserId = null } = params;
    const defaultRoute = getDefaultLandingRoute(user);

    if (hasRole(user, "ADMIN") || user.activeMode === "SERVICE_PROVIDER") {
        return defaultRoute;
    }

    const isDifferentUser = Boolean(previousUserId && previousUserId !== user.id);
    if (suppressRedirect || readLogoutMarker() || isDifferentUser) {
        return defaultRoute;
    }

    const returnPath = sanitizeReturnPath(locationState);
    if (
        !returnPath ||
        returnPath.startsWith("/admin") ||
        returnPath.startsWith("/provider/dashboard") ||
        returnPath.startsWith("/provider/activation")
    ) {
        return defaultRoute;
    }

    return returnPath;
};

export async function performSessionLogout(params: {
    logoutRequest: () => Promise<unknown>;
    clearAuth: (options?: ClearAuthOptions) => void;
    navigate: NavigateFunction;
}): Promise<void> {
    const { logoutRequest, clearAuth, navigate } = params;

    try {
        await logoutRequest();
    } catch (error) {
        console.error("Logout failed:", error);
    } finally {
        useProviderOnboardingStore.getState().clearDraft();
        try {
            if (typeof sessionStorage !== "undefined") {
                sessionStorage.removeItem("pending_otp_email");
            }
        } catch {
            // Ignore storage access errors
        }
        clearAuth({ fromLogout: true });
        navigate("/login", { replace: true, state: null });
    }
}