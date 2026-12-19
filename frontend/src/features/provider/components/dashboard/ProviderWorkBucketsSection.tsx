import React, { useState } from "react";
import { Link } from "react-router-dom";
import { Briefcase, CalendarClock, CalendarPlus, Shield } from "lucide-react";
import { SectionHeader } from "../../../../components/UI/SectionHeader";
import { ProviderDashboardWorkCard } from "./ProviderDashboardWorkCard";
import type {
  ProviderDashboardData,
  ProviderDashboardWorkItem,
} from "../../types/providerDashboardTypes";

type WorkTabKey =
  | "upcoming"
  | "rescheduled"
  | "ongoing"
  | "postponements"
  | "completionReview";

interface ProviderWorkBucketsSectionProps {
  workBuckets: ProviderDashboardData["workBuckets"];
  serverNowMs: number;
  onOpenExecutionModal: (item: ProviderDashboardWorkItem) => void;
  onOpenExpectedStartDateModal?: (item: ProviderDashboardWorkItem) => void;
}

export const ProviderWorkBucketsSection: React.FC<ProviderWorkBucketsSectionProps> = ({
  workBuckets,
  serverNowMs,
  onOpenExecutionModal,
  onOpenExpectedStartDateModal,
}) => {
  const [activeTab, setActiveTab] = useState<WorkTabKey>("upcoming");

  const tabs: Array<{
    key: WorkTabKey;
    label: string;
    items: ProviderDashboardWorkItem[];
    emptyText: string;
    showRoadmap?: boolean;
  }> = [
    {
      key: "upcoming",
      label: "Upcoming Scheduled",
      items: workBuckets.upcomingScheduled,
      emptyText: "No upcoming scheduled projects at the moment.",
    },
    {
      key: "rescheduled",
      label: "Rescheduled",
      items: workBuckets.rescheduled,
      emptyText: "No rescheduled projects waiting for start.",
    },
    {
      key: "ongoing",
      label: "Ongoing Work",
      items: workBuckets.ongoing,
      emptyText: "No projects currently in ongoing execution.",
      showRoadmap: true,
    },
    {
      key: "postponements",
      label: "Postponement Requests",
      items: workBuckets.postponementRequested,
      emptyText: "No postponement requests awaiting admin review.",
    },
    {
      key: "completionReview",
      label: "Awaiting Completion Review",
      items: workBuckets.awaitingCompletionReview,
      emptyText: "No submitted completion evidence awaiting admin review.",
    },
  ];

  const currentTab = tabs.find((t) => t.key === activeTab) ?? tabs[0]!;

  return (
    <section className="space-y-4" aria-label="Upcoming and ongoing work">
      <SectionHeader
        icon={Briefcase}
        iconClassName="text-emerald-600"
        title="Upcoming & Ongoing Work"
        subtitle="Active operational queue organized by current execution state."
        actionTo="/provider/assigned-work"
        actionLabel="View All Assigned Work"
      />

      <div className="rounded-xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
        <div
          role="tablist"
          aria-label="Provider work states"
          className="flex flex-wrap gap-1 border-b border-slate-200 bg-slate-50/70 px-3 pt-2"
        >
          {tabs.map((tab) => {
            const active = tab.key === activeTab;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.key)}
                className={`inline-flex items-center gap-1.5 rounded-t-lg border-b-2 px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? "border-blue-600 bg-white text-blue-700"
                    : "border-transparent text-slate-600 hover:text-slate-900"
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                    active
                      ? "bg-blue-100 text-blue-700"
                      : "bg-slate-200/80 text-slate-700"
                  }`}
                >
                  {tab.items.length}
                </span>
              </button>
            );
          })}
        </div>

        <div className="p-4">
          {currentTab.items.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500">
              {currentTab.emptyText}
            </div>
          ) : (
            <div className="space-y-3">
              {currentTab.items.map((item) => (
                <ProviderDashboardWorkCard
                  key={item.id}
                  item={item}
                  serverNowMs={serverNowMs}
                  showRoadmap={Boolean(currentTab.showRoadmap)}
                  actions={
                    <>
                      {item.actionEligibility.canRequestPostponement && (
                        <button
                          type="button"
                          onClick={() => onOpenExecutionModal(item)}
                          className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 cursor-pointer"
                        >
                          <CalendarClock className="size-3.5" aria-hidden="true" />
                          <span>Request Postponement</span>
                        </button>
                      )}
                      <Link
                        to={item.linkTo || `/provider/issues/${item.id}`}
                        className="inline-flex items-center rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        View Work
                      </Link>
                    </>
                  }
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {workBuckets.awaitingAdminOther.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs space-y-2">
          <p className="text-xs font-semibold text-slate-700">
            Pending Admin NOC Approval / Operational Release ({workBuckets.awaitingAdminOther.length})
          </p>
          <div className="divide-y divide-slate-100">
            {workBuckets.awaitingAdminOther.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
              >
                <span className="font-medium text-slate-800">{item.title}</span>
                <div className="flex items-center gap-3">
                  <span className="text-slate-500">{item.nextActionLabel}</span>
                  <Link
                    to={item.linkTo}
                    className="font-semibold text-blue-600 hover:underline"
                  >
                    Inspect
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {workBuckets.ngoOwnFundedPlanned.length > 0 && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/30 p-4 shadow-2xs space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-indigo-900">
            <Shield className="size-4 text-indigo-600" aria-hidden="true" />
            <span>
              NGO Own-Funded Planned Projects ({workBuckets.ngoOwnFundedPlanned.length})
            </span>
          </div>
          <p className="text-[11px] text-indigo-800">
            Own-funded NGO activities bypass community operational support releases. Set an expected start date to activate execution scheduling and work-start controls.
          </p>
          <div className="divide-y divide-indigo-100">
            {workBuckets.ngoOwnFundedPlanned.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
              >
                <span className="font-medium text-slate-900">{item.title}</span>
                <div className="flex items-center gap-3">
                  {item.actionEligibility.canSubmitExpectedStartDate &&
                    onOpenExpectedStartDateModal && (
                      <button
                        type="button"
                        onClick={() => onOpenExpectedStartDateModal(item)}
                        className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
                      >
                        <CalendarPlus className="size-3.5" aria-hidden="true" />
                        <span>Set Expected Start Date</span>
                      </button>
                    )}
                  <Link
                    to={`/provider/issues/${item.id}`}
                    className="font-semibold text-indigo-700 hover:underline"
                  >
                    View Project
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
