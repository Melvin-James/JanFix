import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { useAcknowledgeAuthenticatedSession, useAuthStore } from "../store/authStore";
import { hasRole } from "../utils/auth";
import LoadingSpinner from "../components/LoadingSpinner";

interface UserModeRouteProps {
  children: ReactNode;
}

export default function UserModeRoute({ children }: UserModeRouteProps) {
  const user = useAuthStore((state) => state.user);
  const isAuthLoading = useAuthStore((state) => state.isAuthLoading);
  const activeMode = useAuthStore((state) => state.activeMode);

  const isAuthorized = Boolean(
    !isAuthLoading && user && !hasRole(user, "ADMIN") && activeMode !== "SERVICE_PROVIDER"
  );
  useAcknowledgeAuthenticatedSession(isAuthorized, user?.id);

  if (isAuthLoading) {
    return <LoadingSpinner />;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  // Admin accounts operate exclusively within /admin and must never access Citizen mode pages
  if (hasRole(user, "ADMIN")) {
    return <Navigate to="/admin" replace />;
  }

  // If in SERVICE_PROVIDER mode, redirect to appropriate provider workspace route
  if (activeMode === "SERVICE_PROVIDER") {
    const isActivated =
      Boolean(user.providerAccess?.isActivated) ||
      user.providerProfile?.status?.providerStatus === "ACTIVE";

    return (
      <Navigate
        to={isActivated ? "/provider/dashboard" : "/provider/activation"}
        replace
      />
    );
  }

  return <>{children}</>;
}
