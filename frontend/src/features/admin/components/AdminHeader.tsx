import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { ChevronDown, LogOut, Menu, User, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuthStore } from "../../../store/authStore";
import { performSessionLogout } from "../../../utils/auth";
import { logoutUser } from "../../auth/services/authService";
import { NotificationBell } from "../../notifications/components/NotificationBell";
import { getAdminInitials } from "../utils/accountDisplay";

interface AdminHeaderProps {
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
}

export default function AdminHeader({ sidebarOpen, onToggleSidebar }: AdminHeaderProps) {
  const navigate = useNavigate();

  const user = useAuthStore((state) => state.user);
  const clearAuth = useAuthStore((state) => state.clearAuth);

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuItemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const focusFirstOnOpenRef = useRef(false);

  const displayName = user?.fullName?.trim() || "Administrator";
  const initials = getAdminInitials(user?.fullName);

  useEffect(() => {
    if (!dropdownOpen) {
      return;
    }

    if (focusFirstOnOpenRef.current) {
      focusFirstOnOpenRef.current = false;
      menuItemRefs.current[0]?.focus();
    }

    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDropdownOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [dropdownOpen]);

  const handleTriggerKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowDown" && !dropdownOpen) {
      event.preventDefault();
      focusFirstOnOpenRef.current = true;
      setDropdownOpen(true);
    }
  };

  const handleMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const items = menuItemRefs.current.filter((item): item is HTMLButtonElement => item !== null);
    if (items.length === 0) return;

    const currentIndex = items.findIndex((item) => item === document.activeElement);

    if (event.key === "ArrowDown") {
      event.preventDefault();
      const nextIndex = currentIndex >= 0 ? (currentIndex + 1) % items.length : 0;
      items[nextIndex]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      const prevIndex = currentIndex > 0 ? currentIndex - 1 : items.length - 1;
      items[prevIndex]?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      items[items.length - 1]?.focus();
    } else if (event.key === "Tab") {
      setDropdownOpen(false);
    }
  };

  const handleMyProfile = () => {
    setDropdownOpen(false);
    navigate("/admin/profile");
  };

  const handleLogout = async () => {
    setDropdownOpen(false);
    await performSessionLogout({
      logoutRequest: logoutUser,
      clearAuth,
      navigate,
    });
  };

  return (
    <header className="sticky top-0 z-40 flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 md:ml-56 md:px-6">
      <button
        type="button"
        className="inline-flex size-9 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 md:hidden cursor-pointer"
        onClick={onToggleSidebar}
        aria-label={sidebarOpen ? "Close navigation" : "Open navigation"}
      >
        {sidebarOpen ? <X className="size-5" /> : <Menu className="size-5" />}
      </button>

      <div className="ml-auto flex items-center gap-2 sm:gap-3">
        <NotificationBell />
        <div className="h-6 w-px bg-slate-200" aria-hidden="true" />

        <div className="relative" ref={dropdownRef}>
          <button
            ref={triggerRef}
            type="button"
            id="admin-account-menu-button"
            aria-label={`${displayName} account menu`}
            aria-haspopup="menu"
            aria-expanded={dropdownOpen}
            aria-controls="admin-account-menu"
            onClick={() => setDropdownOpen((prev) => !prev)}
            onKeyDown={handleTriggerKeyDown}
            className="flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 py-1 pl-1 pr-2.5 text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 cursor-pointer"
          >
            <span
              className="flex size-8 shrink-0 items-center justify-center rounded-full bg-blue-100 text-xs font-semibold text-blue-700"
              aria-hidden="true"
            >
              {initials ? initials : <User className="size-4" />}
            </span>

            <span className="hidden min-w-0 flex-col items-start text-left sm:flex max-w-[150px] lg:max-w-[200px]">
              <span className="w-full truncate text-xs font-semibold text-slate-800 leading-tight">
                {displayName}
              </span>
              {user?.email && (
                <span className="hidden lg:block w-full truncate text-[11px] text-slate-500 leading-tight">
                  {user.email}
                </span>
              )}
            </span>

            <ChevronDown
              className={`size-3.5 shrink-0 text-slate-500 transition-transform duration-150 ${
                dropdownOpen ? "rotate-180" : ""
              }`}
              aria-hidden="true"
            />
          </button>

          {dropdownOpen && (
            <div
              id="admin-account-menu"
              role="menu"
              aria-orientation="vertical"
              aria-labelledby="admin-account-menu-button"
              onKeyDown={handleMenuKeyDown}
              className="absolute right-0 z-50 mt-2 w-60 origin-top-right rounded-xl border border-slate-200 bg-white py-1.5 shadow-lg ring-1 ring-black/5 focus:outline-none"
            >
              <div className="border-b border-slate-100 px-4 py-2.5">
                <p className="truncate text-sm font-semibold text-slate-900">{displayName}</p>
                {user?.email && (
                  <p className="mt-0.5 truncate text-xs text-slate-500">{user.email}</p>
                )}
              </div>

              <div className="py-1">
                <button
                  ref={(el) => {
                    menuItemRefs.current[0] = el;
                  }}
                  type="button"
                  role="menuitem"
                  onClick={handleMyProfile}
                  className="flex w-full items-center gap-2.5 px-4 py-2 text-left text-sm text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700 focus:bg-blue-50 focus:text-blue-700 focus:outline-none cursor-pointer"
                >
                  <User className="size-4 shrink-0 text-slate-500" aria-hidden="true" />
                  <span>My Profile</span>
                </button>

                <div role="separator" className="my-1 border-t border-slate-100" />

                <button
                  ref={(el) => {
                    menuItemRefs.current[1] = el;
                  }}
                  type="button"
                  role="menuitem"
                  onClick={handleLogout}
                  className="flex w-full items-center gap-2.5 px-4 py-2 text-left text-sm font-medium text-red-600 transition-colors hover:bg-red-50 focus:bg-red-50 focus:outline-none cursor-pointer"
                >
                  <LogOut className="size-4 shrink-0" aria-hidden="true" />
                  <span>Logout</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
