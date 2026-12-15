import { useEffect, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import {
  AlertCircle,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  FileText,
  HandCoins,
  LayoutDashboard,
  SlidersHorizontal,
  Tags,
  TrendingUp,
  UserCheck,
  Users,
  Wrench,
  type LucideIcon,
} from "lucide-react";

interface NavItem {
  label: string;
  icon: LucideIcon;
  to: string;
  exact?: boolean;
}

interface NavGroup {
  id: string;
  label: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    id: "overview",
    label: "Overview",
    items: [{ label: "Dashboard", icon: LayoutDashboard, to: "/admin", exact: true }],
  },
  {
    id: "operations",
    label: "Operations",
    items: [
      { label: "Issues", icon: AlertCircle, to: "/admin/issues" },
      { label: "Proposals", icon: ClipboardCheck, to: "/admin/proposals" },
      { label: "NOC Management", icon: FileText, to: "/admin/noc-management" },
    ],
  },
  {
    id: "finance",
    label: "Finance",
    items: [
      { label: "JanFix Funds", icon: HandCoins, to: "/admin/funds" },
      { label: "Provider Releases", icon: HandCoins, to: "/admin/provider-releases" },
      { label: "Platform Revenue", icon: TrendingUp, to: "/admin/platform-revenue" },
      {
        label: "Fund Release Settings",
        icon: SlidersHorizontal,
        to: "/admin/fund-release-settings",
      },
    ],
  },
  {
    id: "directory-catalog",
    label: "Directory & Catalog",
    items: [
      {
        label: "Provider Applications",
        icon: UserCheck,
        to: "/admin/provider-applications",
      },
      { label: "Service Providers", icon: Wrench, to: "/admin/service-providers" },
      { label: "Users", icon: Users, to: "/admin/users" },
      { label: "Categories", icon: Tags, to: "/admin/categories" },
    ],
  },
];

function isItemActive(pathname: string, item: NavItem): boolean {
  if (item.exact) {
    return pathname === item.to;
  }
  return pathname === item.to || pathname.startsWith(`${item.to}/`);
}

interface AdminSidebarProps {
  open: boolean;
  onNavigate: () => void;
}

export default function AdminSidebar({ open, onNavigate }: AdminSidebarProps) {
  const { pathname } = useLocation();
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({
    overview: true,
    operations: true,
    finance: true,
    "directory-catalog": true,
  });

  useEffect(() => {
    const activeGroup = NAV_GROUPS.find((group) =>
      group.items.some((item) => isItemActive(pathname, item))
    );
    if (activeGroup) {
      setExpandedGroups((prev) =>
        prev[activeGroup.id] ? prev : { ...prev, [activeGroup.id]: true }
      );
    }
  }, [pathname]);

  const toggleGroup = (groupId: string) => {
    setExpandedGroups((prev) => ({
      ...prev,
      [groupId]: !prev[groupId],
    }));
  };

  return (
    <>
      {open && (
        <button
          type="button"
          aria-label="Close navigation"
          className="fixed inset-0 z-40 bg-slate-900/20 md:hidden"
          onClick={onNavigate}
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-56 flex-col border-r border-slate-200 bg-slate-100 transition-transform duration-200 md:translate-x-0 ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-16 shrink-0 items-center border-b border-slate-200 px-5">
          <div>
            <p className="text-xl font-bold text-slate-900">JanFix</p>
            <p className="text-[10px] text-slate-500">Admin Console</p>
          </div>
        </div>

        <nav
          className="flex-1 overflow-y-auto space-y-4 p-3"
          aria-label="Admin navigation"
        >
          {NAV_GROUPS.map((group) => {
            const isExpanded = expandedGroups[group.id] !== false;
            const panelId = `admin-nav-group-${group.id}`;

            return (
              <div key={group.id} className="space-y-1">
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  aria-controls={panelId}
                  onClick={() => toggleGroup(group.id)}
                  className="flex w-full items-center justify-between rounded-md px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500 hover:bg-slate-200/60 hover:text-slate-700 cursor-pointer"
                >
                  <span>{group.label}</span>
                  {isExpanded ? (
                    <ChevronDown className="size-3.5 text-slate-400" />
                  ) : (
                    <ChevronRight className="size-3.5 text-slate-400" />
                  )}
                </button>

                {isExpanded && (
                  <div id={panelId} className="space-y-1">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const active = isItemActive(pathname, item);

                      const classes = `flex h-9 items-center gap-2.5 rounded-md px-3 text-sm font-medium transition-colors ${
                        active
                          ? "bg-blue-600 text-white"
                          : "text-slate-600 hover:bg-slate-200/70 hover:text-slate-900"
                      }`;

                      return (
                        <NavLink
                          key={item.to}
                          to={item.to}
                          end={Boolean(item.exact)}
                          onClick={onNavigate}
                          className={classes}
                        >
                          <Icon className="size-4 shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </NavLink>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>
      </aside>
    </>
  );
}
