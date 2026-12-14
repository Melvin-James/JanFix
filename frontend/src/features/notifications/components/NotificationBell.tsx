import React, { useState, useEffect, useRef } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import {
  Bell,
  Check,
  CheckCheck,
  Clock,
  CheckCircle2,
  AlertCircle,
  Info,
  Target,
  CalendarCheck,
} from "lucide-react";
import {
  getNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
} from "../services/notificationService";
import { useAuthStore } from "../../../store/authStore";
import type { NotificationItem } from "../types/notificationTypes";

export const NotificationBell: React.FC = () => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const user = useAuthStore((state) => state.user);
  const activeMode = useAuthStore((state) => state.activeMode);
  const isAdmin = Boolean(user?.roles?.includes("ADMIN"));
  const isAdminContext = isAdmin && pathname.startsWith("/admin");
  const isProviderContext = activeMode === "SERVICE_PROVIDER";
  const [isOpen, setIsOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const fetchLatestNotifications = async () => {
    try {
      const data = await getNotifications(1, 10);
      setNotifications(data.notifications || []);
      setUnreadCount(data.unreadCount || 0);
    } catch {
      // Ignore background fetch error if unauthenticated
    }
  };

  useEffect(() => {
    void fetchLatestNotifications();
    const interval = setInterval(() => {
      void fetchLatestNotifications();
    }, 30000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen]);

  const handleToggle = () => {
    if (!isOpen) {
      setLoading(true);
      fetchLatestNotifications().finally(() => setLoading(false));
    }
    setIsOpen((prev) => !prev);
  };

  const handleMarkAsRead = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await markNotificationAsRead(id);
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
    } catch (err) {
      console.error("Failed to mark notification as read", err);
    }
  };

  const handleMarkAllAsRead = async () => {
    try {
      await markAllNotificationsAsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch (err) {
      console.error("Failed to mark all as read", err);
    }
  };

  const getNotificationIcon = (type: string) => {
    switch (type) {
      case "PROPOSAL_SELECTED":
        return <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />;
      case "REPORTER_PROPOSAL_SELECTED":
        return <CheckCircle2 className="h-4 w-4 text-blue-600 shrink-0" />;
      case "GOAL_REACHED":
        return <Target className="h-4 w-4 text-emerald-600 shrink-0" />;
      case "EXPECTED_START_DATE_SUBMITTED":
      case "WORK_RESCHEDULED":
        return <CalendarCheck className="h-4 w-4 text-indigo-600 shrink-0" />;
      case "WORK_POSTPONEMENT_REQUESTED":
      case "WORK_DELAYED":
        return <Clock className="h-4 w-4 text-amber-600 shrink-0" />;
      case "WORK_POSTPONEMENT_APPROVED":
      case "WORK_STARTED":
        return <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />;
      case "WORK_POSTPONEMENT_REJECTED":
        return <AlertCircle className="h-4 w-4 text-red-600 shrink-0" />;
      case "PROPOSAL_NOT_SELECTED":
        return <Info className="h-4 w-4 text-slate-500 shrink-0" />;
      default:
        return <AlertCircle className="h-4 w-4 text-amber-500 shrink-0" />;
    }
  };

  const getNotificationDestination = (
    item: NotificationItem
  ): { to: string; label: string } | null => {
    if (
      item.type === "EXPECTED_START_DATE_SUBMITTED" &&
      (isAdmin || isAdminContext)
    ) {
      return {
        to: item.issueId
          ? `/admin/provider-releases?tab=ready&issueId=${item.issueId}`
          : "/admin/provider-releases",
        label: "View Provider Releases",
      };
    }

    if (
      item.type === "COMPLETION_PROOF_SUBMITTED" &&
      (isAdmin || isAdminContext) &&
      item.issueId
    ) {
      return {
        to: `/admin/issues/${item.issueId}`,
        label: "Review Completion Proof",
      };
    }

    if (item.type === "OPERATIONAL_SUPPORT_RELEASED" && isProviderContext) {
      return {
        to: "/provider/wallet",
        label: "View Wallet",
      };
    }

    if (item.type === "GOAL_REACHED" && isProviderContext) {
      return {
        to: item.issueId
          ? `/provider/goal-reached?issueId=${item.issueId}`
          : "/provider/goal-reached",
        label: "View Goal Reached",
      };
    }

    if (
      (item.type === "WORK_POSTPONEMENT_REQUESTED" ||
        item.type === "WORK_DELAYED" ||
        item.type === "WORK_RESCHEDULED" ||
        item.type === "WORK_STARTED") &&
      (isAdmin || isAdminContext)
    ) {
      return {
        to: item.issueId
          ? `/admin/provider-releases?tab=awaiting&issueId=${item.issueId}`
          : "/admin/provider-releases?tab=awaiting",
        label: "View Awaiting Completion",
      };
    }

    if (
      (item.type === "WORK_POSTPONEMENT_APPROVED" ||
        item.type === "WORK_POSTPONEMENT_REJECTED" ||
        item.type === "WORK_DELAYED" ||
        item.type === "COMPLETION_PROOF_REJECTED" ||
        item.type === "ISSUE_RESOLVED") &&
      isProviderContext
    ) {
      return {
        to: item.issueId
          ? `/provider/issues/${item.issueId}`
          : "/provider/assigned-work",
        label: "View Execution",
      };
    }

    if (item.issueId) {
      return {
        to: `/issues/${item.issueId}`,
        label: "View Issue",
      };
    }

    return null;
  };

  const handleNotificationClick = (
    item: NotificationItem,
    destination: { to: string; label: string } | null
  ) => {
    if (!item.isRead) {
      void markNotificationAsRead(item.id)
        .then(() => {
          setNotifications((prev) =>
            prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n))
          );
          setUnreadCount((prev) => Math.max(0, prev - 1));
        })
        .catch(() => {});
    }
    if (destination) {
      setIsOpen(false);
      navigate(destination.to);
    }
  };

  const formatTimestamp = (dateStr: string) => {
    try {
      const date = new Date(dateStr);
      return date.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return dateStr;
    }
  };

  return (
    <div className="relative inline-block" ref={containerRef}>
      <button
        type="button"
        onClick={handleToggle}
        className="relative rounded-full p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
        aria-label="Notifications"
      >
        <Bell className="h-5 w-5" />
        {unreadCount > 0 && (
          <span className="absolute top-1 right-1 flex h-4 w-4 items-center justify-center rounded-full bg-red-600 text-[10px] font-bold text-white shadow-xs">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-xl border border-slate-200 bg-white shadow-xl z-50 overflow-hidden">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 bg-slate-50/50">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-slate-900">Notifications</span>
              {unreadCount > 0 && (
                <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-semibold text-blue-800">
                  {unreadCount} new
                </span>
              )}
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllAsRead}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-800 transition-colors cursor-pointer"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                <span>Mark all as read</span>
              </button>
            )}
          </div>

          {/* List */}
          <div className="max-h-[380px] overflow-y-auto divide-y divide-slate-100">
            {loading ? (
              <div className="py-8 text-center text-xs text-slate-500">
                Loading notifications...
              </div>
            ) : notifications.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                No notifications yet.
              </div>
            ) : (
              notifications.map((item) => {
                const destination = getNotificationDestination(item);
                const isActionableSpecial =
                  item.type === "EXPECTED_START_DATE_SUBMITTED" ||
                  item.type === "GOAL_REACHED";

                return (
                <div
                  key={item.id}
                  onClick={
                    isActionableSpecial && destination
                      ? () => handleNotificationClick(item, destination)
                      : undefined
                  }
                  className={`p-3.5 transition-colors hover:bg-slate-50/80 flex items-start gap-3 ${
                    !item.isRead ? "bg-blue-50/30" : ""
                  } ${isActionableSpecial && destination ? "cursor-pointer" : ""}`}
                >
                  <div className="mt-0.5">{getNotificationIcon(item.type)}</div>
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className={`text-xs font-semibold ${!item.isRead ? "text-slate-900" : "text-slate-700"}`}>
                        {item.title}
                      </p>
                      {!item.isRead && (
                        <button
                          type="button"
                          onClick={(e) => handleMarkAsRead(item.id, e)}
                          title="Mark as read"
                          className="rounded p-1 text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors shrink-0 cursor-pointer"
                        >
                          <Check className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {item.message}
                    </p>
                    <div className="flex items-center justify-between pt-1 text-[11px] text-slate-400">
                      <span className="flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {formatTimestamp(item.createdAt)}
                      </span>
                      {destination && (
                        <Link
                          to={destination.to}
                          onClick={(e) => {
                            e.stopPropagation();
                            setIsOpen(false);
                          }}
                          className="font-medium text-blue-600 hover:text-blue-800 transition-colors"
                        >
                          {destination.label} &rarr;
                        </Link>
                      )}
                    </div>
                  </div>
                </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};

