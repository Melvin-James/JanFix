import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Bell,
  Briefcase,
  CalendarClock,
  CheckCircle2,
  Clock,
  RefreshCw,
  Wallet,
} from "lucide-react";
import ProviderLayout from "../components/workspace/ProviderLayout";
import { StatKpiCard } from "../../../components/UI/StatKpiCard";
import { SectionHeader } from "../../../components/UI/SectionHeader";
import {
  ActivityFeedList,
  type ActivityFeedEntry,
} from "../../../components/UI/ActivityFeedList";
import { LoadingState } from "../../../components/UI/LoadingState";
import { ErrorState } from "../../../components/UI/ErrorState";
import { ProviderExecutionModal } from "../components/workspace/ProviderExecutionModal";
import { UpdateCompletionModal } from "../components/workspace/UpdateCompletionModal";
import { ExpectedStartDateModal } from "../components/workspace/ExpectedStartDateModal";
import { ProviderPriorityWorkSection } from "../components/dashboard/ProviderPriorityWorkSection";
import { ProviderWorkBucketsSection } from "../components/dashboard/ProviderWorkBucketsSection";
import { ProviderOpportunitiesSection } from "../components/dashboard/ProviderOpportunitiesSection";
import { ProviderFinancialSummaryCard } from "../components/dashboard/ProviderFinancialSummaryCard";
import { getProviderDashboard } from "../services/providerDashboardService";
import type {
  ProviderDashboardData,
  ProviderDashboardWorkItem,
} from "../types/providerDashboardTypes";
import type { Issue } from "../../issues/types/issue";
import { formatPaiseToINR } from "../../../utils/currency";
import { formatScheduledDateTime } from "../../../utils/date";
import { getNotificationDestination } from "../../notifications/utils/notificationRouting";

function toModalIssue(item: ProviderDashboardWorkItem): Issue {
  return {
    id: item.id,
    createdBy: item.createdBy,
    title: item.title,
    description: item.description,
    category: item.category,
    categoryName: item.categoryName,
    images: item.images,
    visibility: item.visibility,
    location: item.location,
    status: item.status,
    executionDetails: item.executionDetails,
    selectedProposal: item.selectedProposal,
    ...(item.fundingType
      ? {
          fundingSnapshot: {
            fundingType: item.fundingType,
            providerBudgetPaise: 0,
            providerBudgetRupees: 0,
            platformFeeRatePercent: 0,
            platformFeePaise: 0,
            platformFeeRupees: 0,
            fundingTargetPaise: 0,
            fundingTargetRupees: 0,
            amountRaisedPaise: 0,
            amountRaisedRupees: 0,
            selectedProposalId: item.selectedProposal?.id ?? "",
            selectedAt: item.createdAt ?? new Date().toISOString(),
          },
        }
      : {}),
    goalReachedAt: item.goalReachedAt,
    isCommunityIssue: item.isCommunityIssue,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

export const ProviderDashboardPage: React.FC = () => {
  const [dashboard, setDashboard] = useState<ProviderDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [executionTarget, setExecutionTarget] =
    useState<ProviderDashboardWorkItem | null>(null);
  const [completionTarget, setCompletionTarget] =
    useState<ProviderDashboardWorkItem | null>(null);
  const [startDateTarget, setStartDateTarget] =
    useState<ProviderDashboardWorkItem | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const seqRef = useRef(0);
  const focusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadDashboard = useCallback(async (isManualRefresh = false) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++seqRef.current;

    try {
      if (isManualRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      const data = await getProviderDashboard(controller.signal);
      if (seqRef.current === seq) {
        setDashboard(data);
      }
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === "CanceledError") return;
      if (seqRef.current !== seq) return;
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message || "Failed to load provider command centre.";
      setError(msg);
    } finally {
      if (seqRef.current === seq) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadDashboard(false);
    return () => {
      abortRef.current?.abort();
    };
  }, [loadDashboard]);

  // Debounced refresh on window focus
  useEffect(() => {
    const onFocus = () => {
      if (focusTimerRef.current) clearTimeout(focusTimerRef.current);
      focusTimerRef.current = setTimeout(() => {
        void loadDashboard(true);
      }, 400);
    };
    window.addEventListener("focus", onFocus);
    return () => {
      if (focusTimerRef.current) clearTimeout(focusTimerRef.current);
      window.removeEventListener("focus", onFocus);
    };
  }, [loadDashboard]);

  const handleMutationSuccess = () => {
    setExecutionTarget(null);
    setCompletionTarget(null);
    setStartDateTarget(null);
    void loadDashboard(true);
  };

  const serverNowMs = dashboard ? new Date(dashboard.serverNow).getTime() : 0;

  const activityEntries: ActivityFeedEntry[] = (dashboard?.recentActivity ?? []).map(
    (act) => {
      const dest = getNotificationDestination(act, {
        isAdmin: false,
        isAdminContext: false,
        isProviderContext: true,
      });
      return {
        id: act.id,
        title: act.title,
        description: act.message,
        timestamp: act.createdAt,
        isUnread: !act.isRead,
        icon: <Bell className="size-4 text-blue-600" aria-hidden="true" />,
        to: dest?.to,
      };
    }
  );

  return (
    <ProviderLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
              {dashboard?.providerDisplayName || "Service Provider Workspace"}
            </p>
            <h1 className="mt-0.5 text-2xl font-bold text-slate-900">
              Service Provider Command Centre
            </h1>
            {dashboard?.serverNow && (
              <p className="mt-1 text-xs text-slate-500">
                Server time (Asia/Kolkata):{" "}
                <span className="font-medium text-slate-700">
                  {formatScheduledDateTime(dashboard.serverNow)}
                </span>
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() => void loadDashboard(true)}
            disabled={loading || refreshing}
            className="inline-flex w-fit items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw
              className={`size-3.5 ${refreshing ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            <span>{refreshing ? "Refreshing..." : "Refresh"}</span>
          </button>
        </div>

        {loading && !dashboard ? (
          <LoadingState message="Loading Service Provider Command Centre..." />
        ) : error && !dashboard ? (
          <div className="rounded-xl border border-red-200 bg-red-50/40">
            <ErrorState message={error} />
            <div className="px-6 pb-5">
              <button
                type="button"
                onClick={() => void loadDashboard(false)}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
              >
                Retry
              </button>
            </div>
          </div>
        ) : dashboard ? (
          <>
            {error && (
              <div
                role="alert"
                className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800"
              >
                {error}
              </div>
            )}

            {/* 5 Mutually Exclusive KPI Cards */}
            <section
              className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5"
              aria-label="Provider KPI Overview"
            >
              <StatKpiCard
                label="Action Required"
                value={dashboard.kpis.actionRequiredCount}
                icon={AlertTriangle}
                tone={dashboard.kpis.actionRequiredCount > 0 ? "amber" : "emerald"}
                to="/provider/assigned-work"
                subtitle="Delayed, due start, reschedule, NOC & completion actions"
              />
              <StatKpiCard
                label="Upcoming Scheduled"
                value={dashboard.kpis.upcomingScheduledCount}
                icon={CalendarClock}
                tone="blue"
                to="/provider/assigned-work?executionStatus=UPCOMING"
                subtitle="Active upcoming & rescheduled start slots"
              />
              <StatKpiCard
                label="Ongoing Work"
                value={dashboard.kpis.ongoingWorkCount}
                icon={Briefcase}
                tone="emerald"
                to="/provider/assigned-work?executionStatus=ONGOING"
                subtitle="Started projects prior to completion review"
              />
              <StatKpiCard
                label="Awaiting Admin Decision"
                value={dashboard.kpis.awaitingAdminDecisionCount}
                icon={Clock}
                tone="indigo"
                to="/provider/assigned-work?executionStatus=POSTPONEMENT_REQUESTED"
                subtitle="NOC, releases, postponements & completion proofs"
              />
              <StatKpiCard
                label="Internal Wallet Balance"
                value={formatPaiseToINR(dashboard.kpis.walletBalancePaise, {
                  alwaysShowDecimals: true,
                })}
                icon={Wallet}
                tone="emerald"
                to="/provider/wallet"
                subtitle={`${dashboard.kpis.completedWalletTransactionsCount} completed credits`}
              />
            </section>

            {/* Priority Work & Action Required */}
            <ProviderPriorityWorkSection
              items={dashboard.actionRequiredItems}
              serverNowMs={serverNowMs}
              onOpenExecutionModal={setExecutionTarget}
              onOpenCompletionModal={setCompletionTarget}
              onOpenExpectedStartDateModal={setStartDateTarget}
            />

            {/* Upcoming & Ongoing Work */}
            <ProviderWorkBucketsSection
              workBuckets={dashboard.workBuckets}
              serverNowMs={serverNowMs}
              onOpenExecutionModal={setExecutionTarget}
              onOpenExpectedStartDateModal={setStartDateTarget}
            />

            {/* Relevant Verified Opportunities */}
            <ProviderOpportunitiesSection
              opportunities={dashboard.opportunities}
              serverNowMs={serverNowMs}
            />

            {/* Recent Activity & Financial Summary */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <section className="space-y-3" aria-label="Recent provider activity">
                <SectionHeader
                  icon={CheckCircle2}
                  iconClassName="text-blue-600"
                  title="Recent Activity"
                  subtitle="Latest updates across assignments, schedules, reviews, and credits."
                />
                <ActivityFeedList
                  items={activityEntries}
                  emptyMessage="No recent provider notifications yet."
                />
              </section>

              <ProviderFinancialSummaryCard summary={dashboard.financialSummary} />
            </div>
          </>
        ) : null}
      </div>

      {/* Reused Action Modals */}
      {executionTarget && (
        <ProviderExecutionModal
          isOpen={Boolean(executionTarget)}
          issue={toModalIssue(executionTarget)}
          onClose={() => setExecutionTarget(null)}
          onIssueUpdated={handleMutationSuccess}
        />
      )}

      {completionTarget && (
        <UpdateCompletionModal
          isOpen={Boolean(completionTarget)}
          issue={toModalIssue(completionTarget)}
          onClose={() => setCompletionTarget(null)}
          onSuccess={handleMutationSuccess}
        />
      )}

      {startDateTarget && (
        <ExpectedStartDateModal
          isOpen={Boolean(startDateTarget)}
          issueId={startDateTarget.id}
          issueTitle={startDateTarget.title}
          initialDate={startDateTarget.executionDetails?.expectedStartDate}
          fundingType={
            startDateTarget.fundingType ??
            startDateTarget.selectedProposal?.fundingType ??
            "COMMUNITY_FUNDING"
          }
          onClose={() => setStartDateTarget(null)}
          onSuccess={handleMutationSuccess}
        />
      )}
    </ProviderLayout>
  );
};

export default ProviderDashboardPage;
