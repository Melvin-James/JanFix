import React from "react";
import { Link } from "react-router-dom";
import { ArrowRight, type LucideIcon } from "lucide-react";

interface SectionHeaderProps {
  icon?: LucideIcon;
  iconClassName?: string;
  title: string;
  subtitle?: string;
  count?: number;
  actionTo?: string;
  actionLabel?: string;
  rightContent?: React.ReactNode;
}

export const SectionHeader: React.FC<SectionHeaderProps> = ({
  icon: Icon,
  iconClassName = "text-blue-600",
  title,
  subtitle,
  count,
  actionTo,
  actionLabel = "View All",
  rightContent,
}) => {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          {Icon && <Icon className={`size-4 shrink-0 ${iconClassName}`} aria-hidden="true" />}
          <h2 className="text-base font-semibold text-slate-900 truncate">{title}</h2>
          {typeof count === "number" && (
            <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
              {count}
            </span>
          )}
        </div>
        {subtitle && (
          <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>
        )}
      </div>

      <div className="flex items-center gap-3 shrink-0">
        {rightContent}
        {actionTo && (
          <Link
            to={actionTo}
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-800 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            <span>{actionLabel}</span>
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
        )}
      </div>
    </div>
  );
};
