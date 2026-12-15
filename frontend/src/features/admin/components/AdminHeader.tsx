import { LogOut, Menu, X } from "lucide-react";

import { useNavigate } from "react-router-dom";

import { useAuthStore } from "../../../store/authStore";

import { logoutUser } from "../../auth/services/authService";
import { NotificationBell } from "../../notifications/components/NotificationBell";

interface AdminHeaderProps {
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
}

export default function AdminHeader({ sidebarOpen, onToggleSidebar }: AdminHeaderProps) {
  const navigate = useNavigate();

  const clearAuth = useAuthStore((state) => state.clearAuth);

  const handleLogout = async () => {
    try {
      await logoutUser();
      clearAuth();
      navigate("/login");
    } catch (error) {
      console.error(error);
    }
  };

  return (
    <header className="sticky top-0 z-40 flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 md:ml-56 md:px-6">
      <button
        type="button"
        className="inline-flex size-9 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 md:hidden"
        onClick={onToggleSidebar}
        aria-label={sidebarOpen ? "Close navigation" : "Open navigation"}
      >
        {sidebarOpen ? <X className="size-5" /> : <Menu className="size-5" />}
      </button>

      <div className="ml-auto flex items-center gap-2 sm:gap-3">
        <NotificationBell />
        <div className="h-6 w-px bg-slate-200" aria-hidden="true" />
        <button
          type="button"
          onClick={handleLogout}
          aria-label="Logout"
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 sm:px-3 sm:text-sm cursor-pointer"
        >
          <LogOut className="size-3.5 sm:size-4" />
          <span>Logout</span>
        </button>
      </div>
    </header>
  );
}
