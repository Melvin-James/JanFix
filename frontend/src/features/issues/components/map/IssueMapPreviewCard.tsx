import React from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Calendar, MapPin, Tag, Users, X } from "lucide-react";
import type { PublicMapIssue } from "../../types/issue";
import { IssueStatusChip } from "../IssueStatusChip";
import { formatPublicLocation } from "../../utils/mapCoordinates";
import { formatDate } from "../../../../utils/date";

export interface IssueMapPreviewCardProps {
  issue: PublicMapIssue;
  onClose?: () => void;
  compact?: boolean;
  className?: string;
}

export const IssueMapPreviewCard: React.FC<IssueMapPreviewCardProps> = ({
  issue,
  onClose,
  compact = false,
  className = "",
}) => {
  const locationLabel = formatPublicLocation(issue.location);
  const formattedDate = issue.createdAt ? formatDate(issue.createdAt) : "";

  return (
    <article
      aria-label={`Selected issue preview: ${issue.title}`}
      onClick={(e) => e.stopPropagation()}
      className={`rounded-xl border border-slate-200 bg-white shadow-lg ${
        compact ? "p-3.5" : "p-4"
      } ${className}`.trim()}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <IssueStatusChip status={issue.status} variant="compact" />
          {issue.isCommunityIssue && (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
              <Users className="h-3 w-3" aria-hidden="true" />
              <span>Community Activity</span>
            </span>
          )}
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close issue preview"
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <h3
        className={`mt-2 font-bold text-slate-900 leading-snug ${
          compact ? "text-sm line-clamp-2" : "text-base line-clamp-2"
        }`}
      >
        {issue.title}
      </h3>

      <div className="mt-2.5 space-y-1.5 text-xs text-slate-600">
        <div className="flex items-center gap-1.5">
          <Tag className="h-3.5 w-3.5 shrink-0 text-blue-600" aria-hidden="true" />
          <span className="font-medium text-slate-700 truncate">
            {issue.categoryName}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
          <span className="truncate">{locationLabel}</span>
        </div>

        {formattedDate && (
          <div className="flex items-center gap-1.5 text-slate-500">
            <Calendar className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
            <span>Reported {formattedDate}</span>
          </div>
        )}
      </div>

      <div className="mt-3.5 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
        <Link
          to={`/issues/${issue.id}`}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-1 transition-colors"
        >
          <span>View Issue</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
};

export default IssueMapPreviewCard;
