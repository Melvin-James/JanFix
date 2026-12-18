import { Navigate } from "react-router-dom";

import type {ReactNode} from "react";

import { useAcknowledgeAuthenticatedSession, useAuthStore } from "../store/authStore";
import { hasRole } from "../utils/auth";

interface ProviderRouteProps{
    children: ReactNode;
}

function ProviderRoute({
    children
}: ProviderRouteProps) {

    const user = useAuthStore(
        state => state.user
    )

    const isAuthLoading = useAuthStore(
        state => state.isAuthLoading
    )

    const isAuthorized = Boolean(
        !isAuthLoading &&
            user &&
            !hasRole(user, "ADMIN") &&
            user.providerProfile &&
            !(
                user.providerAccess?.isApproved ||
                user.providerProfile.status?.applicationStatus === "APPROVED"
            )
    );
    useAcknowledgeAuthenticatedSession(isAuthorized, user?.id);

    if(isAuthLoading){
        return null;
    }

    if(!user){
        return <Navigate to="/login" replace />;
    }

    if(hasRole(user, "ADMIN")){
        return <Navigate to="/admin" replace />;
    }

    if(!user.providerProfile){
        return(
            <Navigate
                to="/home"
                replace
            />
        )
    }

    if (user?.providerAccess?.isApproved || user.providerProfile.status?.applicationStatus === "APPROVED") {
        return <Navigate to="/home" replace />;
    }

    return children;

}

export default ProviderRoute;