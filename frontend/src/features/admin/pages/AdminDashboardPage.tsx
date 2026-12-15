import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  FileCheck,
  HandCoins,
  RefreshCw,
  SlidersHorizontal,
  UserCheck,
} from "lucide-react";
import { AdminErrorState, AdminLoadingState } from "../components";
import { StatKpiCard } from "../../../components/UI/StatKpiCard";
import { SectionHeader } from "../../../components/UI/SectionHeader";
import {
  ActivityFeedList,
  type ActivityFeedEntry,
} from "../../../components/UI/ActivityFeedList";
import { AdminReportedIssuesSection } from "../components/dashboard/AdminReportedIssuesSection";
import { AdminClosedProposalsSection } from "../components/dashboard/AdminClosedProposalsSection";
import { AdminOperationalReleasesSection } from "../components/dashboard/AdminOperationalReleasesSection";
import { AdminExecutionOversightSection } from "../components/dashboard/AdminExecutionOversightSection";
import { AdminCompletionAndExceptionsSection } from "../components/dashboard/AdminCompletionAndExceptionsSection";
import { getAdminDashboard } from "../services/adminDashboardService";
import type { AdminDashboardData } from "../types/adminDashboardTypes";
import { formatScheduledDateTime } from "../../../utils/date";

export default function AdminDashboardPage() {
  const [dashboard, setDashboard] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

      const data = await getAdminDashboard(controller.signal);
      if (seqRef.current === seq) {
        setDashboard(data);
      }
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === "CanceledError") return;
      if (seqRef.current !== seq) return;
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message || "Failed to load admin operations dashboard.";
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

  const activityItems: ActivityFeedEntry[] = (dashboard?.recentActivity ?? []).map(
    (act) => ({
      id: act.id,
      title: act.title,
      description: act.description,
      timestamp: act.timestamp,
      icon: <Activity className="size-4 text-blue-600" aria-hidden="true" />,
      to: act.linkTo,
    })
  );

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 p-4 sm:p-6">
      {/* Control Centre Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Operations Control Centre
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            Platform moderation, proposal selection, operational support releases, and field oversight.
            {dashboard?.serverNow && (
              <>
                {" "}
                • Server time (Asia/Kolkata):{" "}
                <span className="font-medium text-slate-700">
                  {formatScheduledDateTime(dashboard.serverNow)}
                </span>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadDashboard(true)}
            disabled={loading || refreshing}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw
              className={`size-3.5 ${refreshing ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            <span>{refreshing ? "Refreshing..." : "Refresh"}</span>
          </button>

          <Link
            to="/admin/fund-release-settings"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <SlidersHorizontal className="size-3.5" aria-hidden="true" />
            <span>Fund Release Settings</span>
          </Link>
        </div>
      </div>

      {loading && !dashboard ? (
        <AdminLoadingState message="Loading Operations Control Centre..." />
      ) : error && !dashboard ? (
        <div className="rounded-xl border border-red-200 bg-red-50/40">
          <AdminErrorState message={error} />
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

          {/* 6 Primary KPI Cards */}
          <section
            className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
            aria-label="Operational KPI overview"
          >
            <StatKpiCard
              label="Awaiting Verification"
              value={dashboard.kpis.awaitingVerification.totalCount}
              icon={AlertCircle}
              tone="blue"
              to="/admin/issues?status=REPORTED"
              subtitle={`${dashboard.kpis.awaitingVerification.eligibleCount} review-eligible • ${dashboard.kpis.awaitingVerification.inWindowCount} in interaction window`}
            />

            <StatKpiCard
              label="Proposal Windows Closed"
              value={dashboard.kpis.closedProposalWindows.awaitingSelectionCount}
              icon={ClipboardCheck}
              tone="indigo"
              to="/admin/proposals?windowState=CLOSED_PENDING_SELECTION"
              subtitle={`${dashboard.kpis.closedProposalWindows.zeroProposalExpiredCount} expired with zero proposals`}
            />

            <StatKpiCard
              label="NOC Reviews Pending"
              value={dashboard.kpis.nocReviewsPendingCount}
              icon={FileCheck}
              tone="amber"
              to="/admin/noc-management?reviewStatus=PENDING"
              subtitle="Uploaded authority permissions awaiting approval"
            />

            <StatKpiCard
              label="Ready for Operational Support Release"
              value={dashboard.kpis.readyForOperationalReleaseCount}
              icon={HandCoins}
              tone="emerald"
              to="/admin/provider-releases?tab=ready"
              subtitle="Community GOAL_REACHED with start dates submitted"
            />

            <StatKpiCard
              label="Completion & Postponement Reviews"
              value={dashboard.kpis.completionAndPostponementReviews.totalUniqueCount}
              icon={CheckCircle2}
              tone="indigo"
              to="/admin/provider-releases?tab=awaiting"
              subtitle={`${dashboard.kpis.completionAndPostponementReviews.completionPendingCount} completion proofs • ${dashboard.kpis.completionAndPostponementReviews.postponementPendingCount} postponement requests`}
            />

            <StatKpiCard
              label="Delayed & Exceptional Projects"
              value={dashboard.kpis.delayedAndExceptionalProjects.totalUniqueCount}
              icon={AlertTriangle}
              tone={
                dashboard.kpis.delayedAndExceptionalProjects.totalUniqueCount > 0
                  ? "red"
                  : "emerald"
              }
              to="/admin/provider-releases?tab=awaiting&executionStatus=DELAYED"
              subtitle={`${dashboard.kpis.delayedAndExceptionalProjects.delayedCount} delayed • ${dashboard.kpis.delayedAndExceptionalProjects.missingScheduleCount} missing schedule • ${dashboard.kpis.delayedAndExceptionalProjects.missingOperationalReleaseCount + dashboard.kpis.delayedAndExceptionalProjects.missingCompletionReleaseCount} release • ${dashboard.kpis.delayedAndExceptionalProjects.walletReconciliationDiscrepancyCount} wallet`}
            />
          </section>

          {/* Compact Secondary Metrics */}
          <section
            className="flex flex-wrap items-center gap-3"
            aria-label="Secondary platform metrics"
          >
            <Link
              to="/admin/provider-applications?status=UNDER_REVIEW"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:border-blue-300"
            >
              <UserCheck className="size-4 text-blue-600" aria-hidden="true" />
              <span>Pending Provider Applications:</span>
              <strong className="text-slate-900">
                {dashboard.secondaryCounts.pendingProviderApplicationsCount}
              </strong>
            </Link>

            <Link
              to="/admin/issues?status=VERIFIED"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:border-emerald-300"
            >
              <CheckCircle2 className="size-4 text-emerald-600" aria-hidden="true" />
              <span>Total Resolved Projects:</span>
              <strong className="text-slate-900">
                {dashboard.secondaryCounts.resolvedProjectsCount}
              </strong>
            </Link>
          </section>

          {/* 2. Recent Reported Issues */}
          <AdminReportedIssuesSection
            items={dashboard.recentReportedIssues}
            eligibleCount={dashboard.kpis.awaitingVerification.eligibleCount}
            inWindowCount={dashboard.kpis.awaitingVerification.inWindowCount}
          />

          {/* 3. Closed Proposal Submission Windows */}
          <AdminClosedProposalsSection
            awaitingSelection={dashboard.closedProposalWindows.awaitingSelection}
            noProposals={dashboard.closedProposalWindows.noProposals}
            awaitingSelectionCount={
              dashboard.kpis.closedProposalWindows.awaitingSelectionCount
            }
            zeroProposalExpiredCount={
              dashboard.kpis.closedProposalWindows.zeroProposalExpiredCount
            }
          />

          {/* 4. Awaiting Operational Support Release */}
          <AdminOperationalReleasesSection
            items={dashboard.readyForOperationalRelease}
            totalCount={dashboard.kpis.readyForOperationalReleaseCount}
          />

          {/* 5. Provider Execution Oversight & Postponements */}
          <AdminExecutionOversightSection
            statusCounts={dashboard.executionOversight.statusCounts}
            postponementRequests={dashboard.executionOversight.postponementRequests}
          />

          {/* 6 & 7. Awaiting Completion Review, NGO Separation, Delayed/Exceptions */}
          <AdminCompletionAndExceptionsSection
            completionReviews={dashboard.completionReviews}
            ngoOwnFundedExecution={dashboard.ngoOwnFundedExecution}
            exceptions={dashboard.exceptions}
          />

          {/* 8. Recent Platform Activity */}
          <section className="space-y-3" aria-label="Recent platform activity">
            <SectionHeader
              icon={Activity}
              iconClassName="text-blue-600"
              title="Recent Platform Activity"
              subtitle="Platform-wide reports, moderation decisions, releases, schedules, and provider updates."
              count={activityItems.length}
            />
            <ActivityFeedList
              items={activityItems}
              emptyMessage="No recent platform activity recorded."
            />
          </section>
        </>
      ) : null}
    </div>
  );
}
