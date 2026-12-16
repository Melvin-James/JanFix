import React from "react";
import {
  getIssueStatusPresentation,
  PUBLIC_STATUS_GROUP_DEFINITIONS,
} from "../utils/issueStatusPresentation";
import { IssueStatusChip } from "./IssueStatusChip";
import type { IssueStatus, PublicMapStatusGroup } from "../types/issue";

export interface IssueStatusLegendProps {
  variant?: "compact" | "full";
  activeGroup?: PublicMapStatusGroup | "ALL";
  onSelectGroup?: (group: PublicMapStatusGroup | "ALL") => void;
  className?: string;
}

const ORDERED_GROUPS: PublicMapStatusGroup[] = [
  "REPORTED",
  "VERIFIED",
  "IN_PROGRESS",
  "RESOLVED",
];

export const IssueStatusLegend: React.FC<IssueStatusLegendProps> = ({
  variant = "full",
  activeGroup,
  onSelectGroup,
  className = "",
}) => {
  if (variant === "compact") {
    return (
      <div
        aria-label="Issue status map legend"
        className={`flex flex-wrap items-center gap-x-4 gap-y-2 ${className}`.trim()}
      >
        {ORDERED_GROUPS.map((groupKey) => {
          const group = PUBLIC_STATUS_GROUP_DEFINITIONS[groupKey];
          return (
            <div
              key={groupKey}
              title={group.description}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1"
            >
              <span className="inline-flex items-center gap-1" aria-hidden="true">
                {group.statuses.map((status) => (
                  <IssueStatusSwatch key={status} status={status} />
                ))}
              </span>
              <span className="text-xs font-medium text-slate-700">
                {group.label}
              </span>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div
      aria-label="Issue status map legend"
      className={`rounded-xl border border-slate-200 bg-white p-4 shadow-2xs ${className}`.trim()}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Status Legend
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Marker colours match each issue&apos;s current civic stage.
          </p>
        </div>
        {onSelectGroup && activeGroup && activeGroup !== "ALL" && (
          <button
            type="button"
            onClick={() => onSelectGroup("ALL")}
            className="text-xs font-medium text-blue-600 hover:text-blue-700 hover:underline cursor-pointer"
          >
            Show all
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {ORDERED_GROUPS.map((groupKey) => {
          const group = PUBLIC_STATUS_GROUP_DEFINITIONS[groupKey];
          const isSelected = activeGroup === groupKey;

          const cardContent = (
            <div className="space-y-2 text-left w-full">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900">
                  {group.label}
                </span>
                {isSelected && (
                  <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
                    Active
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {group.statuses.map((status) => (
                  <IssueStatusChip
                    key={status}
                    status={status}
                    variant="compact"
                    surface="solid"
                  />
                ))}
              </div>
              <p className="text-[11px] text-slate-500 leading-snug">
                {group.description}
              </p>
            </div>
          );

          if (onSelectGroup) {
            return (
              <button
                key={groupKey}
                type="button"
                onClick={() =>
                  onSelectGroup(isSelected ? "ALL" : groupKey)
                }
                aria-pressed={isSelected}
                className={`flex rounded-lg border p-3 transition-colors cursor-pointer ${
                  isSelected
                    ? "border-blue-500 bg-blue-50/50 ring-1 ring-blue-500"
                    : "border-slate-200 bg-slate-50/50 hover:border-slate-300 hover:bg-slate-50"
                }`}
              >
                {cardContent}
              </button>
            );
          }

          return (
            <div
              key={groupKey}
              className="flex rounded-lg border border-slate-200 bg-slate-50/50 p-3"
            >
              {cardContent}
            </div>
          );
        })}
      </div>
    </div>
  );
};

const IssueStatusSwatch: React.FC<{ status: IssueStatus }> = ({ status }) => {
  const presentation = getIssueStatusPresentation(status);
  return (
    <span
      data-legend-status={status}
      title={presentation.label}
      className={`inline-block h-2.5 w-2.5 rounded-full border ${presentation.solidClasses}`}
    />
  );
};

export default IssueStatusLegend;
