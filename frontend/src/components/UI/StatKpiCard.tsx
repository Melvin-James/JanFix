import React from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, type LucideIcon } from "lucide-react";

export type KpiTone = "blue" | "emerald" | "amber" | "red" | "indigo" | "slate";
export type KpiBadgeVariant = "neutral" | "amber" | "red" | "emerald" | "blue";

const TONE_CLASSES: Record<KpiTone, { iconBg: string; borderHover: string }> = {
  blue: {
    iconBg: "bg-blue-50 text-blue-600",
    borderHover: "hover:border-blue-300",
  },
  emerald: {
    iconBg: "bg-emerald-50 text-emerald-600",
    borderHover: "hover:border-emerald-300",
  },
  amber: {
    iconBg: "bg-amber-50 text-amber-600",
    borderHover: "hover:border-amber-300",
  },
  red: {
    iconBg: "bg-red-50 text-red-600",
    borderHover: "hover:border-red-300",
  },
  indigo: {
    iconBg: "bg-indigo-50 text-indigo-600",
    borderHover: "hover:border-indigo-300",
  },
  slate: {
    iconBg: "bg-slate-100 text-slate-600",
    borderHover: "hover:border-slate-300",
  },
};

const BADGE_CLASSES: Record<KpiBadgeVariant, string> = {
  neutral: "bg-slate-100 text-slate-700 border-slate-200",
  amber: "bg-amber-50 text-amber-800 border-amber-200",
  red: "bg-red-50 text-red-700 border-red-200",
  emerald: "bg-emerald-50 text-emerald-800 border-emerald-200",
  blue: "bg-blue-50 text-blue-700 border-blue-200",
};

interface StatKpiCardProps {
  label: string;
  value: string | number;
  icon: LucideIcon;
  tone?: KpiTone;
  to?: string;
  onClick?: () => void;
  subtitle?: string;
  badgeText?: string;
  badgeVariant?: KpiBadgeVariant;
  ariaLabel?: string;
}

export const StatKpiCard: React.FC<StatKpiCardProps> = ({
  label,
  value,
  icon: Icon,
  tone = "blue",
  to,
  onClick,
  subtitle,
  badgeText,
  badgeVariant = "neutral",
  ariaLabel,
}) => {
  const toneStyle = TONE_CLASSES[tone];
  const baseClass = `group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-2xs transition-colors ${
    to || onClick ? `${toneStyle.borderHover} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 cursor-pointer` : ""
  }`;

  const content = (
    <>
      <div className="flex items-start justify-between gap-2">
        <div
          className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${toneStyle.iconBg}`}
        >
          <Icon className="size-4" aria-hidden="true" />
        </div>
        <div className="flex items-center gap-1.5">
          {badgeText && (
            <span
              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${BADGE_CLASSES[badgeVariant]}`}
            >
              {badgeText}
            </span>
          )}
          {(to || onClick) && (
            <ArrowUpRight
              className="size-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-slate-600"
              aria-hidden="true"
            />
          )}
        </div>
      </div>
      <div className="mt-3">
        <p className="text-xs font-medium text-slate-500">{label}</p>
        <p className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
          {value}
        </p>
        {subtitle && (
          <p className="mt-1 text-[11px] text-slate-500 line-clamp-2">{subtitle}</p>
        )}
      </div>
    </>
  );

  if (to) {
    return (
      <Link
        to={to}
        className={baseClass}
        aria-label={ariaLabel || `${label}: ${value}`}
      >
        {content}
      </Link>
    );
  }

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`${baseClass} text-left`}
        aria-label={ariaLabel || `${label}: ${value}`}
      >
        {content}
      </button>
    );
  }

  return (
    <article className={baseClass} aria-label={ariaLabel || `${label}: ${value}`}>
      {content}
    </article>
  );
};
