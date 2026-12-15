import React, { useState } from "react";
import { Link } from "react-router-dom";
import { ClipboardCheck, Clock } from "lucide-react";
import { AdminCard } from "..";
import { SectionHeader } from "../../../../components/UI/SectionHeader";
import { formatScheduledDateTime } from "../../../../utils/date";
import type { AdminDashboardClosedProposalWindow } from "../../types/adminDashboardTypes";

function formatElapsedSince(ms: number): string {
  const mins = Math.max(0, Math.floor(ms / 60000));
  const days = Math.floor(mins / (24 * 60));
  const hours = Math.floor((mins % (24 * 60)) / 60);
  if (days > 0) return `${days}d ${hours}h overdue`;
  if (hours > 0) return `${hours}h ${mins % 60}m ago`;
  return `${mins}m ago`;
}

interface AdminClosedProposalsSectionProps {
  awaitingSelection: AdminDashboardClosedProposalWindow[];
  noProposals: AdminDashboardClosedProposalWindow[];
  awaitingSelectionCount: number;
  zeroProposalExpiredCount: number;
}

export const AdminClosedProposalsSection: React.FC<AdminClosedProposalsSectionProps> = ({
  awaitingSelection,
  noProposals,
  awaitingSelectionCount,
  zeroProposalExpiredCount,
}) => {
  const [tab, setTab] = useState<"selection" | "zero">("selection");
  const visibleItems = tab === "selection" ? awaitingSelection : noProposals;

  return (
    <section className="space-y-3" aria-label="Closed proposal submission windows">
      <SectionHeader
        icon={ClipboardCheck}
        iconClassName="text-indigo-600"
        title="Closed Proposal Submission Windows"
        subtitle="Server-verified expired 5-day windows awaiting proposal selection or follow-up."
        count={awaitingSelectionCount}
        actionTo="/admin/proposals?windowState=CLOSED_PENDING_SELECTION"
        actionLabel="View Selection Queue"
      />

      <AdminCard className="overflow-hidden">
        <div
          role="tablist"
          aria-label="Closed proposal window types"
          className="flex flex-wrap gap-1 border-b border-slate-200 bg-slate-50/70 px-4 pt-2"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === "selection"}
            onClick={() => setTab("selection")}
            className={`inline-flex items-center gap-1.5 rounded-t-lg border-b-2 px-3 py-2 text-xs font-semibold cursor-pointer ${
              tab === "selection"
                ? "border-blue-600 bg-white text-blue-700"
                : "border-transparent text-slate-600 hover:text-slate-900"
            }`}
          >
            <span>Awaiting Selection</span>
            <span className="rounded-full bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold text-indigo-800">
              {awaitingSelectionCount}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === "zero"}
            onClick={() => setTab("zero")}
            className={`inline-flex items-center gap-1.5 rounded-t-lg border-b-2 px-3 py-2 text-xs font-semibold cursor-pointer ${
              tab === "zero"
                ? "border-blue-600 bg-white text-blue-700"
                : "border-transparent text-slate-600 hover:text-slate-900"
            }`}
          >
            <span>No Proposals</span>
            <span className="rounded-full bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
              {zeroProposalExpiredCount}
            </span>
          </button>
        </div>

        <div className="p-4">
          {visibleItems.length === 0 ? (
            <p className="py-5 text-center text-xs text-slate-500">
              {tab === "selection"
                ? "No closed proposal windows are awaiting selection."
                : "No expired proposal windows have zero submitted proposals."}
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {visibleItems.map((win) => (
                <div
                  key={win.issueId}
                  className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={win.linkTo}
                        className="text-sm font-semibold text-slate-900 hover:text-blue-600 hover:underline truncate"
                      >
                        {win.title}
                      </Link>
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                        {win.categoryName}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                          win.hasProposals
                            ? "border-indigo-200 bg-indigo-50 text-indigo-800"
                            : "border-slate-200 bg-slate-100 text-slate-700"
                        }`}
                      >
                        {win.selectionStatusLabel}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                      <span>
                        <strong className="text-slate-800">
                          {win.submittedProposalCount}
                        </strong>{" "}
                        {win.submittedProposalCount === 1 ? "proposal" : "proposals"} submitted
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="size-3 text-slate-400" aria-hidden="true" />
                        Closed {formatScheduledDateTime(win.proposalDeadlineAt)} (
                        {formatElapsedSince(win.timeSinceDeadlineMs)})
                      </span>
                    </div>
                  </div>

                  <Link
                    to={win.linkTo}
                    className={`inline-flex w-fit items-center rounded-lg px-3 py-1.5 text-xs font-semibold shrink-0 ${
                      win.hasProposals
                        ? "bg-indigo-600 text-white hover:bg-indigo-700"
                        : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {win.hasProposals ? "Review & Select" : "View Issue"}
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>
      </AdminCard>
    </section>
  );
};
