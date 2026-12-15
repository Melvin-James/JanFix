import React from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  CalendarPlus,
  CheckCircle2,
  FileWarning,
  Play,
  RefreshCw,
} from "lucide-react";
import { SectionHeader } from "../../../../components/UI/SectionHeader";
import { ProviderDashboardWorkCard } from "./ProviderDashboardWorkCard";
import type { ProviderDashboardWorkItem } from "../../types/providerDashboardTypes";

interface ProviderPriorityWorkSectionProps {
  items: ProviderDashboardWorkItem[];
  serverNowMs: number;
  onOpenExecutionModal: (item: ProviderDashboardWorkItem) => void;
  onOpenCompletionModal: (item: ProviderDashboardWorkItem) => void;
  onOpenExpectedStartDateModal: (item: ProviderDashboardWorkItem) => void;
}

export const ProviderPriorityWorkSection: React.FC<ProviderPriorityWorkSectionProps> = ({
  items,
  serverNowMs,
  onOpenExecutionModal,
  onOpenCompletionModal,
  onOpenExpectedStartDateModal,
}) => {
  const renderPrimaryAction = (item: ProviderDashboardWorkItem) => {
    const elig = item.actionEligibility;

    if (elig.canReschedule) {
      return (
        <button
          type="button"
          onClick={() => onOpenExecutionModal(item)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
        >
          <RefreshCw className="size-3.5" aria-hidden="true" />
          <span>Submit Replacement Schedule</span>
        </button>
      );
    }

    if (elig.canStartWork) {
      return (
        <button
          type="button"
          onClick={() => onOpenExecutionModal(item)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
        >
          <Play className="size-3.5" aria-hidden="true" />
          <span>
            {item.priorityActionType === "DELAYED_WORK"
              ? "Resume & Start Work"
              : "Start Work"}
          </span>
        </button>
      );
    }

    if (elig.canSubmitCompletion) {
      return (
        <button
          type="button"
          onClick={() => onOpenCompletionModal(item)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
        >
          <CheckCircle2 className="size-3.5" aria-hidden="true" />
          <span>
            {item.priorityActionType === "COMPLETION_PROOF_UPDATE"
              ? "Update Completion Proof"
              : "Submit Completion Proof"}
          </span>
        </button>
      );
    }

    if (elig.canSubmitExpectedStartDate) {
      return (
        <button
          type="button"
          onClick={() => onOpenExpectedStartDateModal(item)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
        >
          <CalendarPlus className="size-3.5" aria-hidden="true" />
          <span>Set Expected Start Date</span>
        </button>
      );
    }

    if (elig.canManageNoc) {
      return (
        <Link
          to="/provider/noc-management?nocStatus=NOT_SUBMITTED"
          className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
        >
          <FileWarning className="size-3.5" aria-hidden="true" />
          <span>{item.nextActionLabel || "Upload NOC"}</span>
        </Link>
      );
    }

    return null;
  };

  return (
    <section id="priority-actions" className="space-y-3" aria-label="Priority work and required actions">
      <SectionHeader
        icon={AlertTriangle}
        iconClassName="text-amber-600"
        title="Priority Work & Action Required"
        subtitle="Work prioritized by operational urgency — delayed items, due starts, rescheduling, completion proofs, start dates, and NOC uploads."
        count={items.length}
        actionTo="/provider/assigned-work"
        actionLabel="Assigned Work"
      />

      {items.length === 0 ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-6 text-center">
          <p className="text-sm font-medium text-emerald-900">
            No pending actions required right now
          </p>
          <p className="mt-1 text-xs text-emerald-700">
            All scheduled projects, permissions, and completion submissions are up to date.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const highlightTone =
              item.priorityActionType === "DELAYED_WORK"
                ? "amber"
                : item.executionDetails?.completionStatus === "REJECTED"
                ? "red"
                : "neutral";

            return (
              <ProviderDashboardWorkCard
                key={item.id}
                item={item}
                serverNowMs={serverNowMs}
                highlightTone={highlightTone}
                actions={
                  <>
                    {renderPrimaryAction(item)}
                    <Link
                      to={`/provider/issues/${item.id}`}
                      className="inline-flex items-center rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      View Work
                    </Link>
                  </>
                }
              />
            );
          })}
        </div>
      )}
    </section>
  );
};
