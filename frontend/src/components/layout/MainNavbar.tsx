import { useState, useRef, useEffect } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import {
  Menu,
  X,
  PanelLeft,
  User,
  LogOut,
  ChevronDown,
  Wrench,
  RefreshCw,
} from "lucide-react";
import { useAuthStore } from "../../store/authStore";
import {
  logoutUser,
  switchMode,
} from "../../features/auth/services/authService";
import { NotificationBell } from "../../features/notifications/components/NotificationBell";
import toast from "react-hot-toast";

interface MainNavbarProps {
  onToggleSidebar?: () => void;
  sidebarOpen?: boolean;
}

function MainNavbar({ onToggleSidebar, sidebarOpen = false }: MainNavbarProps) {
  const navigate = useNavigate();
  const location = useLocation();

  const isHome = location.pathname === "/" || location.pathname === "/home";
  const isFeed =
    location.pathname.startsWith("/feed") ||
    location.pathname.startsWith("/issues");
  const isMap = location.pathname.startsWith("/map");
  const isCommunity =
    location.pathname.startsWith("/community") ||
    location.pathname.startsWith("/community-activities");

  const clearAuth = useAuthStore((state) => state.clearAuth);
  const user = useAuthStore((state) => state.user);
  const activeMode = useAuthStore((state) => state.activeMode);
  const setUser = useAuthStore((state) => state.setUser);

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [isSwitchingMode, setIsSwitchingMode] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Close dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setDropdownOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDropdownOpen(false);
      }
    };

    if (dropdownOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      document.addEventListener("keydown", handleKeyDown);
    }

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [dropdownOpen]);

  const handleLogout = async () => {
    try {
      setDropdownOpen(false);
      await logoutUser();
      navigate("/login", { replace: true, state: null });
      clearAuth();
    } catch (error) {
      console.error("Logout failed:", error);
    }
  };

  const isApprovedProvider = Boolean(user?.providerAccess?.isApproved);

  const handleModeSwitch = async () => {
    if (isSwitchingMode) return;
    setIsSwitchingMode(true);
    setSwitchError(null);
    try {
      const targetMode =
        activeMode === "SERVICE_PROVIDER" ? "USER" : "SERVICE_PROVIDER";
      const response = await switchMode(targetMode);
      setUser(response.data.user);
      toast.success("Service Provider mode activated");
      setDropdownOpen(false);
      if (targetMode === "SERVICE_PROVIDER") {
        if (response.data.isActivated) {
          navigate("/provider/dashboard");
        } else {
          navigate("/provider/activation");
        }
      } else {
        navigate("/home");
      }
    } catch (err: unknown) {
      console.error("Failed to switch mode:", err);
      const message =
        err && typeof err === "object" && "response" in err
          ? (err as { response?: { data?: { message?: string } } }).response
              ?.data?.message
          : "Failed to switch mode.";
      setSwitchError(message || "Failed to switch mode.");
    } finally {
      setIsSwitchingMode(false);
    }
  };

  const handleProfileClick = () => {
    setDropdownOpen(false);
    navigate("/profile");
  };

  return (
    <header className="sticky top-0 z-50 border-b border-slate-200 bg-white/80 backdrop-blur">
      <nav className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
        {/* Logo */}
        <div className="flex items-center gap-2">
          {/* Main mobile navigation toggle */}
          <button
            type="button"
            onClick={() => setMobileNavOpen((prev) => !prev)}
            className="rounded-lg p-2 text-slate-700 transition hover:bg-slate-100 md:hidden"
            aria-label={mobileNavOpen ? "Close navigation" : "Open navigation"}
            aria-expanded={mobileNavOpen}
          >
            {mobileNavOpen ? <X size={22} /> : <Menu size={22} />}
          </button>

          {/* Profile sidebar toggle - only inside ProfileLayout */}
          {onToggleSidebar && (
            <button
              type="button"
              onClick={onToggleSidebar}
              className="rounded-lg p-2 text-slate-700 transition hover:bg-slate-100 lg:hidden"
              aria-label={
                sidebarOpen ? "Close profile sidebar" : "Open profile sidebar"
              }
              aria-expanded={sidebarOpen}
            >
              <PanelLeft size={22} />
            </button>
          )}

          <Link
            to="/home"
            className="flex items-center gap-2 text-lg font-bold text-blue-700 hover:text-blue-800 transition-colors"
            onClick={() => setMobileNavOpen(false)}
          >
            JanFix
          </Link>
        </div>

        {/* Navigation */}
        <ul className="hidden gap-8 text-sm font-medium text-slate-600 md:flex">
          <li>
            <Link
              to="/"
              className={
                isHome
                  ? "text-blue-600 font-semibold"
                  : "hover:text-slate-900 transition-colors"
              }
            >
              Home
            </Link>
          </li>
          <li>
            <Link
              to="/feed"
              className={
                isFeed
                  ? "text-blue-600 font-semibold"
                  : "hover:text-slate-900 transition-colors"
              }
            >
              Feed
            </Link>
          </li>
          <li>
            <Link
              to="/map"
              className={
                isMap
                  ? "text-blue-600 font-semibold"
                  : "hover:text-slate-900 transition-colors"
              }
            >
              Map
            </Link>
          </li>
          <li>
            <Link
              to="/community-activities"
              className={
                isCommunity
                  ? "text-blue-600 font-semibold"
                  : "hover:text-slate-900 transition-colors"
              }
            >
              Community Activities
            </Link>
          </li>
        </ul>

        {mobileNavOpen && (
          <div className="absolute left-0 right-0 top-full border-b border-slate-200 bg-white shadow-lg md:hidden">
            <nav className="mx-auto flex max-w-7xl flex-col gap-1 px-6 py-3">
              <Link
                to="/"
                onClick={() => setMobileNavOpen(false)}
                className={`rounded-lg px-4 py-3 text-sm font-medium ${
                  isHome
                    ? "bg-blue-50 text-blue-700"
                    : "text-slate-600 hover:bg-slate-50"
                }`}
              >
                Home
              </Link>

              <Link
                to="/feed"
                onClick={() => setMobileNavOpen(false)}
                className={`rounded-lg px-4 py-3 text-sm font-medium ${
                  isFeed
                    ? "bg-blue-50 text-blue-700"
                    : "text-slate-600 hover:bg-slate-50"
                }`}
              >
                Feed
              </Link>

              <Link
                to="/map"
                onClick={() => setMobileNavOpen(false)}
                className={`rounded-lg px-4 py-3 text-sm font-medium ${
                  isMap
                    ? "bg-blue-50 text-blue-700"
                    : "text-slate-600 hover:bg-slate-50"
                }`}
              >
                Map
              </Link>

              <Link
                to="/community-activities"
                onClick={() => setMobileNavOpen(false)}
                className={`rounded-lg px-4 py-3 text-sm font-medium ${
                  isCommunity
                    ? "bg-blue-50 text-blue-700"
                    : "text-slate-600 hover:bg-slate-50"
                }`}
              >
                Community Activities
              </Link>
            </nav>
          </div>
        )}

        {/* Right Actions: Notifications & Account Profile */}
        <div className="flex items-center gap-3">
          <NotificationBell />

          {/* Account Profile Icon & Dropdown */}
          <div className="relative" ref={dropdownRef}>
          <button
            type="button"
            id="user-profile-menu-button"
            aria-label="User account menu"
            aria-haspopup="true"
            aria-expanded={dropdownOpen}
            onClick={() => setDropdownOpen((prev) => !prev)}
            className="flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 py-1 pl-1 pr-2 text-slate-700 hover:bg-slate-100 hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 transition-all cursor-pointer"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-100 text-blue-700">
              <User className="h-4 w-4" />
            </div>
            <span className="hidden sm:inline text-xs font-medium text-slate-700 max-w-[120px] truncate">
              {user?.fullName ?? "Profile"}
            </span>
            <ChevronDown
              className={`h-3.5 w-3.5 text-slate-500 transition-transform duration-200 ${
                dropdownOpen ? "rotate-180" : ""
              }`}
            />
          </button>

          {/* Dropdown Menu */}
          {dropdownOpen && (
            <div
              role="menu"
              aria-orientation="vertical"
              aria-labelledby="user-profile-menu-button"
              className="absolute right-0 mt-2 w-56 origin-top-right rounded-xl border border-slate-200 bg-white py-1.5 shadow-lg ring-1 ring-black/5 z-50 focus:outline-none"
            >
              {/* Header Info */}
              <div className="px-4 py-2 border-b border-slate-100">
                <p className="text-sm font-semibold text-slate-900 truncate">
                  {user?.fullName ?? "Citizen"}
                </p>
                <p className="text-xs text-slate-500 truncate mt-0.5">
                  {user?.email ?? ""}
                </p>
              </div>

              {/* Menu Items */}
              <div className="py-1">
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleProfileClick}
                  className="flex w-full items-center gap-2.5 px-4 py-2 text-sm text-slate-700 hover:bg-blue-50 hover:text-blue-700 transition-colors text-left cursor-pointer"
                >
                  <User className="h-4 w-4 text-slate-500" />
                  <span>Profile</span>
                </button>

                {isApprovedProvider && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleModeSwitch}
                    disabled={isSwitchingMode}
                    className="flex w-full items-center gap-2.5 px-4 py-2 text-sm font-medium text-blue-700 hover:bg-blue-50 transition-colors text-left cursor-pointer disabled:opacity-60"
                  >
                    {isSwitchingMode ? (
                      <RefreshCw className="h-4 w-4 animate-spin text-blue-600" />
                    ) : (
                      <Wrench className="h-4 w-4 text-blue-600" />
                    )}
                    <span>
                      {isSwitchingMode
                        ? "Switching Mode..."
                        : activeMode === "SERVICE_PROVIDER"
                          ? "Switch to User Mode"
                          : "Switch to Service Provider Mode"}
                    </span>
                  </button>
                )}

                {switchError && (
                  <p className="px-4 py-1 text-xs text-red-600 leading-tight">
                    {switchError}
                  </p>
                )}
              </div>

              <div className="border-t border-slate-100 py-1">
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleLogout}
                  className="flex w-full items-center gap-2.5 px-4 py-2 text-sm text-red-600 hover:bg-red-50 transition-colors text-left cursor-pointer"
                >
                  <LogOut className="h-4 w-4 text-red-500" />
                  <span>Logout</span>
                </button>
              </div>
            </div>
          )}
          </div>
        </div>
      </nav>
    </header>
  );
}

export default MainNavbar;
