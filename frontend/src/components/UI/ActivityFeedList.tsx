import React from "react";
import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { formatRelativeTime, formatScheduledDateTime } from "../../utils/date";

export interface ActivityFeedEntry {
  id: string;
  title: string;
  description: string;
  timestamp: string;
  isUnread?: boolean;
  icon?: React.ReactNode;
  to?: string;
}

interface ActivityFeedListProps {
  items: ActivityFeedEntry[];
  emptyMessage?: string;
}

export const ActivityFeedList: React.FC<ActivityFeedListProps> = ({
  items,
  emptyMessage = "No recent activity recorded yet.",
}) => {
  if (items.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
        {emptyMessage}
      </div>
    );
  }

  return (
    <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white shadow-2xs">
      {items.map((item) => {
        const inner = (
          <div className="flex items-start justify-between gap-3 px-4 py-3">
            <div className="flex min-w-0 items-start gap-3">
              {item.icon && <div className="mt-0.5 shrink-0">{item.icon}</div>}
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <p className="text-xs font-semibold text-slate-900 truncate">
                    {item.title}
                  </p>
                  {item.isUnread && (
                    <span
                      className="size-2 rounded-full bg-blue-600 shrink-0"
                      title="Unread"
                      aria-label="Unread notification"
                    />
                  )}
                </div>
                <p className="mt-0.5 text-xs text-slate-600 line-clamp-2">
                  {item.description}
                </p>
                <p
                  className="mt-1 text-[11px] text-slate-400"
                  title={formatScheduledDateTime(item.timestamp)}
                >
                  {formatRelativeTime(item.timestamp)} •{" "}
                  {formatScheduledDateTime(item.timestamp)}
                </p>
              </div>
            </div>
            {item.to && (
              <ChevronRight
                className="mt-1 size-4 shrink-0 text-slate-400"
                aria-hidden="true"
              />
            )}
          </div>
        );

        if (item.to) {
          return (
            <Link
              key={item.id}
              to={item.to}
              className={`block transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-blue-600 ${
                item.isUnread ? "bg-blue-50/30" : ""
              }`}
            >
              {inner}
            </Link>
          );
        }

        return (
          <div key={item.id} className={item.isUnread ? "bg-blue-50/30" : ""}>
            {inner}
          </div>
        );
      })}
    </div>
  );
};
