import type { ReactNode } from "react";

import { Navigate } from "react-router-dom";

import { useAcknowledgeAuthenticatedSession, useAuthStore } from "../store/authStore";

import LoadingSpinner from "../components/LoadingSpinner";

interface RoleProtectedRouteProps {

    children: ReactNode;

    allowedRoles: string[];
}

function RoleProtectedRoute({ children, allowedRoles }: RoleProtectedRouteProps) {

    const user = useAuthStore((state) => state.user);

    const isAuthLoading = useAuthStore((state) => state.isAuthLoading);

    const isAuthorized = Boolean(
        !isAuthLoading && user && user.roles.some((role) => allowedRoles.includes(role))
    );
    useAcknowledgeAuthenticatedSession(isAuthorized, user?.id);

    if (isAuthLoading) { return <LoadingSpinner /> }

    if (!user) {

        return (
            <Navigate
                to="/login"
                replace
            />
        );
    }

    if (
       !user.roles.some(
            role => allowedRoles.includes(role)
       )
    ) {

        return (
            <Navigate
                to="/home"
                replace
            />
        );
    }

    return <>{children}</>;
}

export default RoleProtectedRoute;