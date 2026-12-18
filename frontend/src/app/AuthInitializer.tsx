import { useCallback, useEffect } from "react";

import { useAuthStore } from "../store/authStore";

import axiosInstance from "../api/axios";

function AuthInitializer() {

    const setAuthLoading = useAuthStore((state) => state.setAuthLoading);

    const setUser = useAuthStore((state) => state.setUser);

    const clearAuth = useAuthStore((state) => state.clearAuth);

    const restoreSession = useCallback(async () => {
        try {
            const response = await axiosInstance.get("/auth/me");
            const { user } = response.data.data;
            setUser(user);
        } catch {
            clearAuth();
        } finally {
            setAuthLoading(false);
        }
    }, [setUser, clearAuth, setAuthLoading]);

    useEffect(() => {
        void restoreSession();
    }, [restoreSession]);

    useEffect(() => {
        // Re-validate session when restored from browser Back/Forward cache (bfcache)
        const handlePageShow = (event: PageTransitionEvent) => {
            if (event.persisted) {
                void restoreSession();
            }
        };
        window.addEventListener("pageshow", handlePageShow);
        return () => window.removeEventListener("pageshow", handlePageShow);
    }, [restoreSession]);

    return null;

}

export default AuthInitializer;