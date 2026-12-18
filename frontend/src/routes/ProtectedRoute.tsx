import { useEffect, type ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";

import { clearLogoutMarker, useAuthStore } from "../store/authStore";

import LoadingSpinner from "../components/LoadingSpinner";

interface ProtectedRouteProps {

    children: ReactNode;
}

function ProtectedRoute({ children }: ProtectedRouteProps) {

    const user = useAuthStore((state) => state.user);

    const isAuthLoading = useAuthStore((state) => state.isAuthLoading);
    const suppressPostLoginRedirect = useAuthStore((state) => state.suppressPostLoginRedirect);
    const location = useLocation();

    useEffect(() => {
        // On a cold unauthenticated load (not right after explicit logout in this SPA),
        // clear any leftover logout marker so deep-link intended redirects work normally.
        if (!isAuthLoading && !user && !suppressPostLoginRedirect) {
            clearLogoutMarker();
        }
    }, [isAuthLoading, user, suppressPostLoginRedirect, location.pathname]);

    if (isAuthLoading) {
        return <LoadingSpinner />;
    }

    if (!user) {
        if (suppressPostLoginRedirect) {
            return <Navigate to="/login" state={null} replace />;
        }
        return <Navigate to="/login" state={{ from: location }} replace />;
    }

    return children;
}

export default ProtectedRoute;