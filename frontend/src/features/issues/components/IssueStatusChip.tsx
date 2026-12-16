import React from "react";
import type { IssueStatus } from "../types/issue";
import { getIssueStatusPresentation } from "../utils/issueStatusPresentation";

export interface IssueStatusChipProps {
  status: IssueStatus;
  variant?: "compact" | "regular" | "marker";
  surface?: "solid" | "soft";
  selected?: boolean;
  showDot?: boolean;
  shortLabel?: boolean;
  className?: string;
}

export const IssueStatusChip: React.FC<IssueStatusChipProps> = ({
  status,
  variant = "regular",
  surface,
  selected = false,
  showDot = true,
  shortLabel = false,
  className = "",
}) => {
  const presentation = getIssueStatusPresentation(status);
  const resolvedSurface = surface ?? (variant === "marker" ? "solid" : "soft");

  const surfaceClasses =
    resolvedSurface === "solid"
      ? presentation.solidClasses
      : presentation.softClasses;

  const sizeClasses =
    variant === "marker"
      ? "px-2 py-0.5 text-[11px] font-semibold leading-tight shadow-md"
      : variant === "compact"
      ? "px-2 py-0.5 text-[11px] font-semibold leading-tight"
      : "px-2.5 py-1 text-xs font-semibold leading-tight";

  const selectedClasses = selected
    ? `${presentation.selectedRingClasses} scale-105 shadow-lg`
    : "";

  const dotColorClass =
    resolvedSurface === "solid"
      ? status === "PERMISSION_PENDING"
        ? "bg-amber-950/75"
        : "bg-white/90"
      : presentation.dotClasses;

  const text = shortLabel ? presentation.shortLabel : presentation.label;

  return (
    <span
      data-status={status}
      data-status-group={presentation.publicGroup}
      className={`inline-flex items-center gap-1.5 rounded-full border whitespace-nowrap transition-all ${surfaceClasses} ${sizeClasses} ${selectedClasses} ${className}`.trim()}
    >
      {showDot && (
        <span
          aria-hidden="true"
          className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotColorClass}`}
        />
      )}
      <span>{text}</span>
    </span>
  );
};

export default IssueStatusChip;
