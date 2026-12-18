import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { useAcknowledgeAuthenticatedSession, useAuthStore } from "../store/authStore";
import { hasRole } from "../utils/auth";
import LoadingSpinner from "../components/LoadingSpinner";

interface ProviderModeRouteProps {
  children: ReactNode;
  allowInactive?: boolean;
}

export default function ProviderModeRoute({
  children,
  allowInactive = false,
}: ProviderModeRouteProps) {
  const user = useAuthStore((state) => state.user);
  const isAuthLoading = useAuthStore((state) => state.isAuthLoading);
  const activeMode = useAuthStore((state) => state.activeMode);

  const isApproved = Boolean(
    user &&
      (Boolean(user.providerAccess?.isApproved) ||
        user.providerProfile?.status?.applicationStatus === "APPROVED")
  );
  const hasPayoutDetails = Boolean(
    user?.providerAccess?.hasPayoutDetails ||
      (user?.providerProfile?.payoutDetails?.accountHolderName &&
        user?.providerProfile?.payoutDetails?.upiId)
  );
  const isActivated = Boolean(
    user?.providerAccess?.isActivated ||
      (user?.providerProfile?.status?.providerStatus === "ACTIVE" && hasPayoutDetails)
  );
  const isAuthorized = Boolean(
    !isAuthLoading &&
      user &&
      !hasRole(user, "ADMIN") &&
      isApproved &&
      activeMode === "SERVICE_PROVIDER" &&
      (allowInactive ? !isActivated : isActivated)
  );
  useAcknowledgeAuthenticatedSession(isAuthorized, user?.id);

  if (isAuthLoading) {
    return <LoadingSpinner />;
  }

  // Must be logged in
  if (!user) {
    return <Navigate to="/login" replace />;
  }

  // Admin accounts must stay in /admin rather than entering provider routes or bouncing to /home
  if (hasRole(user, "ADMIN")) {
    return <Navigate to="/admin" replace />;
  }

  // Must be an approved provider
  if (!isApproved) {
    return <Navigate to="/home" replace />;
  }

  // Must have activeMode === "SERVICE_PROVIDER"
  if (activeMode !== "SERVICE_PROVIDER") {
    return <Navigate to="/home" replace />;
  }

  // If this is the activation gate page (/provider/activation):
  if (allowInactive) {
    if (isActivated) {
      // Already activated -> go directly to provider dashboard
      return <Navigate to="/provider/dashboard" replace />;
    }
    return <>{children}</>;
  }

  // Standard provider workspace routes require an activated account with payout details submitted
  if (!isActivated) {
    return <Navigate to="/provider/activation" replace />;
  }

  return <>{children}</>;
}
