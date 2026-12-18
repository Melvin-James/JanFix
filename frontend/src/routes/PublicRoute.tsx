import { Navigate, useLocation } from "react-router-dom";

import { useAuthStore } from "../store/authStore";

import LoadingSpinner from "../components/LoadingSpinner";

import ProviderRedirect from "../features/provider/components/ProviderRedirect";

import type { ReactNode } from "react";

import { hasRole, resolvePostLoginTarget } from "../utils/auth";

interface PublicRouteProps {
  
  children: ReactNode;

}

function PublicRoute({ children }: PublicRouteProps) {

    const user =
        useAuthStore((state) => state.user);

    const isAuthLoading =
        useAuthStore((state) => state.isAuthLoading);

    const activeMode =
        useAuthStore((state) => state.activeMode);

    const suppressPostLoginRedirect =
        useAuthStore((state) => state.suppressPostLoginRedirect);

    const previousUserId =
        useAuthStore((state) => state.previousUserId);

    const location = useLocation();

    if (isAuthLoading) {

        return <LoadingSpinner />;
    }

    if (!user) {

        return <>{children}</>;
    }

    if (hasRole(user, "ADMIN")) {

        return <Navigate to="/admin" replace />;
    }

    if (activeMode === "SERVICE_PROVIDER") {

        return <ProviderRedirect />;
    }

    const target = resolvePostLoginTarget({
        user,
        locationState: location.state,
        suppressRedirect: suppressPostLoginRedirect,
        previousUserId,
    });

    return <Navigate to={target} replace />;
}

export default PublicRoute;