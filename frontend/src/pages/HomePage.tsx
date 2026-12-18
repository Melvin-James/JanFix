import { Link, useNavigate } from "react-router-dom";

import {
  AlertCircle,
  Users,
  LifeBuoy,
  CheckCircle2,
  Wrench,
  ArrowRight,
  RefreshCw,
} from "lucide-react";

import { useState, useCallback } from "react";
import { useAuthStore } from "../store/authStore";
import { switchMode } from "../features/auth/services/authService";
import { useProviderOnboardingStore } from "../features/provider/store/providerOnboardingStore";
import { ReportIssueModal } from "../features/issues/components/ReportIssueModal";
import { IssueCard } from "../features/issues/components/IssueCard";
import { HomepageMapPreview } from "../features/issues/components/home/HomepageMapPreview";
import { HomepagePublicStats } from "../features/issues/components/home/HomepagePublicStats";
import { FeaturedCommunityActivity } from "../features/issues/components/home/FeaturedCommunityActivity";
import { ErrorState } from "../components/UI/ErrorState";
import { getFeedIssues } from "../features/issues/services/issueService";
import type { Issue } from "../features/issues/types/issue";
import { useIntersectionObserver } from "../hooks/useIntersectionObserver";
import { useDeferredFetch } from "../hooks/useDeferredFetch";
import MainLayout from "../layouts/MainLayout";

function HomePage() {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const setUser = useAuthStore((state) => state.setUser);
  const [isSwitchingMode, setIsSwitchingMode] = useState(false);
  const isApprovedProvider = Boolean(user?.providerAccess?.isApproved);

  const handleProviderModeSwitch = async () => {
    if (isSwitchingMode) return;
    setIsSwitchingMode(true);
    try {
      const response = await switchMode("SERVICE_PROVIDER");
      setUser(response.data.user);
      if (response.data.isActivated) {
        navigate("/provider/dashboard");
      } else {
        navigate("/provider/activation");
      }
    } catch (err) {
      console.error("Failed to switch to provider mode:", err);
    } finally {
      setIsSwitchingMode(false);
    }
  };
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [recentReportedIssue, setRecentReportedIssue] = useState<Issue | null>(null);
  const [homeRefreshTrigger, setHomeRefreshTrigger] = useState(0);

  const { ref: recentIssuesRef, hasIntersected: recentHasIntersected } =
    useIntersectionObserver<HTMLElement>();

  const loadRecentIssues = useCallback(async (signal: AbortSignal) => {
    const response = await getFeedIssues({ page: 1, pageSize: 4 }, signal);
    return response.issues;
  }, []);

  const {
    data: recentIssues,
    setData: setRecentIssues,
    loading: recentLoading,
    error: recentError,
    retry: retryRecentIssues,
  } = useDeferredFetch<Issue[]>({
    enabled: recentHasIntersected,
    fetcher: loadRecentIssues,
    initialData: [],
    refreshTrigger: homeRefreshTrigger,
    errorMessage: "Failed to load recent community issues.",
  });

  const handleRecentIssueVoteChange = useCallback(
    (issueId: string, hasUpvoted: boolean, upvoteCount: number) => {
      setRecentIssues((prev) =>
        prev.map((item) =>
          item.id === issueId ? { ...item, hasUpvoted, upvoteCount } : item
        )
      );
    },
    [setRecentIssues]
  );

  const steps = [
    { icon: AlertCircle, title: "Report", desc: "Snap a photo and pin the location of any civic issue in seconds." },
    { icon: Users, title: "Participate", desc: "Join local cleanup drives and community-led events in your neighborhood." },
    { icon: LifeBuoy, title: "Support", desc: "Upvote reports and back initiatives to get the attention of local authorities." },
    { icon: CheckCircle2, title: "Track", desc: "Follow real-time status updates on your reports and see them resolved." },
  ];

  const clearDraft = useProviderOnboardingStore(
    state => state.clearDraft
  );

  return (
    <MainLayout>
      <div className="mx-auto max-w-7xl px-6 py-10 space-y-16">
        {/* Success Alert if newly created */}
        {recentReportedIssue && (
          <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 p-4 shadow-xs">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
              <div>
                <p className="text-sm font-semibold text-emerald-900">
                  Issue successfully created: "{recentReportedIssue.title}"
                </p>
                <p className="text-xs text-emerald-700">
                  Status: {recentReportedIssue.status} • Location: {recentReportedIssue.location.address}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setRecentReportedIssue(null)}
              className="text-xs font-medium text-emerald-800 hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Hero */}
        <section className="grid gap-10 lg:grid-cols-2 lg:items-center">
          <div>
            <h1 className="text-4xl font-bold leading-tight md:text-5xl">
              Together, We Can Improve Our City
            </h1>
            <p className="mt-4 max-w-lg text-slate-600">
              JanFix empowers citizens to report civic issues, join community-driven
              initiatives, and track the real-time progress of urban improvements.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => setIsReportModalOpen(true)}
                className="cursor-pointer rounded-md bg-blue-600 px-5 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-blue-700 transition-colors"
              >
                Report an Issue
              </button>
              <Link to="/feed" className="rounded-md border border-blue-600 px-5 py-2.5 text-sm font-medium text-blue-600 hover:bg-blue-50 transition-colors">
                Explore Community Feed
              </Link>
            </div>
          </div>
          <img
            src="https://upload.wikimedia.org/wikipedia/commons/8/8f/Kochi_Skyline.jpg?utm_source=en.wikipedia.org&utm_campaign=imageinfo&utm_content=thumbnail_unscaled"
            alt="City skyline at night"
            className="h-72 w-full rounded-xl object-cover shadow-md lg:h-96"
          />
        </section>

        {/* How It Works */}
        <section>
          <h2 className="text-center text-2xl font-semibold">How It Works</h2>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map(({ icon: Icon, title, desc }) => (
              <div key={title} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <Icon className="h-6 w-6 text-blue-600" />
                <h3 className="mt-3 font-semibold">{title}</h3>
                <p className="mt-1 text-sm text-slate-600">{desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Recently Reported Issues */}
        <section
          ref={recentIssuesRef}
          aria-labelledby="recent-issues-heading"
          className="space-y-6"
        >
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
            <div>
              <h2
                id="recent-issues-heading"
                className="text-2xl font-bold tracking-tight text-slate-900"
              >
                Recently Reported Issues
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                See the latest civic issues reported in your community.
              </p>
            </div>
            <Link
              to="/feed"
              className="inline-flex items-center gap-1 text-sm font-semibold text-blue-600 hover:text-blue-700 hover:underline transition-colors shrink-0"
            >
              <span>View All Issues</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          {!recentHasIntersected || recentLoading ? (
            <div
              role="status"
              aria-label="Loading recent community issues"
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6"
            >
              <span className="sr-only">Loading recent issues...</span>
              {[0, 1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="h-80 animate-pulse rounded-xl border border-slate-200 bg-white p-4"
                >
                  <div className="h-36 w-full rounded-lg bg-slate-200" />
                  <div className="mt-4 h-4 w-3/4 rounded bg-slate-200" />
                  <div className="mt-2 h-3 w-full rounded bg-slate-100" />
                  <div className="mt-2 h-3 w-2/3 rounded bg-slate-100" />
                </div>
              ))}
            </div>
          ) : recentError ? (
            <div className="rounded-xl border border-red-200 bg-white p-6 shadow-xs text-center">
              <ErrorState message={recentError} className="p-2" />
              <button
                type="button"
                onClick={retryRecentIssues}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Retry</span>
              </button>
            </div>
          ) : recentIssues.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center shadow-xs">
              <p className="text-sm text-slate-500">
                No civic issues reported yet. Be the first to report an issue in your neighborhood!
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {recentIssues.map((issue) => (
                <IssueCard
                  key={issue.id}
                  issue={issue}
                  onVoteChange={handleRecentIssueVoteChange}
                />
              ))}
            </div>
          )}
        </section>

        {/* Explore Your Neighbourhood */}
        <HomepageMapPreview refreshTrigger={homeRefreshTrigger} />
      </div>

      {/* Live Public Civic Statistics */}
      <HomepagePublicStats refreshTrigger={homeRefreshTrigger} />

      <div className="mx-auto max-w-7xl px-6 py-16 space-y-16">
        {/* Featured Community Activity (not triggered by regular citizen issue reports) */}
        <FeaturedCommunityActivity />

        {/* Become a Service Provider CTA */}
        <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-700 p-8 text-white shadow-lg md:p-12">
          <div className="grid gap-6 md:grid-cols-[1fr_auto] md:items-center">
            <div className="max-w-2xl">
              <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-medium uppercase tracking-wide">
                <Wrench className="h-3.5 w-3.5" /> For Service Providers
              </div>

              <h2 className="mt-4 text-3xl font-bold md:text-4xl">
                Help Build Better Communities
              </h2>

              <p className="mt-3 text-blue-100">
                Join JanFix as a verified service provider and contribute to solving
                real civic issues in your community. Whether you're an individual
                professional, NGO, volunteer group, or organization, your skills can
                help restore public spaces and improve everyday life.
              </p>

              <ul className="mt-4 grid gap-2 text-sm text-blue-50 sm:grid-cols-2">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-300" />
                  Verified provider profile
                </li>

                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-300" />
                  Receive community work opportunities
                </li>

                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-300" />
                  Build trust through completed projects
                </li>

                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-300" />
                  Create a measurable local impact
                </li>
              </ul>
            </div>

            {isApprovedProvider ? (
              <button
                type="button"
                onClick={handleProviderModeSwitch}
                disabled={isSwitchingMode}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-white px-6 py-3 text-sm font-semibold text-blue-700 shadow-md hover:bg-blue-50 cursor-pointer disabled:opacity-75 transition-all"
              >
                {isSwitchingMode ? (
                  <RefreshCw className="h-4 w-4 animate-spin text-blue-600" />
                ) : (
                  <Wrench className="h-4 w-4 text-blue-600" />
                )}
                <span>{isSwitchingMode ? "Switching..." : "Switch to Service Provider Mode"}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <Link
                to="/provider/onboarding/step-1"
                onClick={clearDraft}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-white px-6 py-3 text-sm font-semibold text-blue-700 shadow-md hover:bg-blue-50"
              >
                Become a Service Provider
                <ArrowRight className="h-4 w-4" />
              </Link>
            )}
          </div>
        </section>
      </div>

      {/* Report Issue Modal */}
      {isReportModalOpen && (
        <ReportIssueModal
          isOpen={true}
          onClose={() => setIsReportModalOpen(false)}
          onSuccess={(created) => {
            setRecentReportedIssue(created);
            setHomeRefreshTrigger((prev) => prev + 1);
          }}
        />
      )}
    </MainLayout>
  );
}

export default HomePage;
