import React, { useCallback, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, MapPin, RefreshCw } from "lucide-react";
import { getPublicMapIssues } from "../../services/issueService";
import type { PublicMapIssue, PublicMapSummary } from "../../types/issue";
import { IssueStatusLegend } from "../IssueStatusLegend";
import { IssueMap } from "../map/IssueMap";
import { useIntersectionObserver } from "../../../../hooks/useIntersectionObserver";
import { useDeferredFetch } from "../../../../hooks/useDeferredFetch";

const HOMEPAGE_MAP_PREVIEW_LIMIT = 25;

const EMPTY_SUMMARY: PublicMapSummary = {
  total: 0,
  reported: 0,
  verified: 0,
  inProgress: 0,
  resolved: 0,
};

interface HomepageMapData {
  issues: PublicMapIssue[];
  summary: PublicMapSummary;
}

const EMPTY_MAP_DATA: HomepageMapData = {
  issues: [],
  summary: EMPTY_SUMMARY,
};

export interface HomepageMapPreviewProps {
  refreshTrigger?: number;
}

export const HomepageMapPreview: React.FC<HomepageMapPreviewProps> = ({
  refreshTrigger = 0,
}) => {
  const [selectedIssueId, setSelectedIssueId] = useState<string | null>(null);
  const { ref: sectionRef, hasIntersected } =
    useIntersectionObserver<HTMLElement>();

  const fetchPreview = useCallback(async (signal: AbortSignal) => {
    const response = await getPublicMapIssues(
      { limit: HOMEPAGE_MAP_PREVIEW_LIMIT },
      signal
    );
    return {
      issues: Array.isArray(response.issues) ? response.issues : [],
      summary: response.summary ?? EMPTY_SUMMARY,
    };
  }, []);

  const { data, loading, error, retry } = useDeferredFetch<HomepageMapData>({
    enabled: hasIntersected,
    fetcher: fetchPreview,
    initialData: EMPTY_MAP_DATA,
    refreshTrigger,
    errorMessage: "Neighbourhood map preview is temporarily unavailable.",
  });

  const issues = data.issues;
  const summary = data.summary;

  const effectiveSelectedIssueId = useMemo(
    () =>
      selectedIssueId && issues.some((item) => item.id === selectedIssueId)
        ? selectedIssueId
        : null,
    [issues, selectedIssueId]
  );

  const reportedCount = summary.reported + summary.verified;

  return (
    <section
      ref={sectionRef}
      aria-label="Explore Your Neighbourhood map preview"
      className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
    >
      <div className="grid gap-6 p-6 sm:p-8 lg:grid-cols-12 lg:items-center">
        {/* Info, counts, legend & CTA */}
        <div className="space-y-5 lg:col-span-5">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-100 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Live Civic Map</span>
            </span>
            <h2 className="mt-3 text-2xl font-bold tracking-tight text-slate-900">
              Explore Your Neighbourhood
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              See verified and reported public civic issues pinned across your
              community. Select any status chip to inspect details or explore
              all reports on the interactive map.
            </p>
          </div>

          {/* Real public summary counts */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              <p className="text-lg font-bold text-slate-900">
                {loading ? "—" : reportedCount}
              </p>
              <p className="text-[11px] font-medium text-slate-500">Reported</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              <p className="text-lg font-bold text-indigo-700">
                {loading ? "—" : summary.inProgress}
              </p>
              <p className="text-[11px] font-medium text-slate-500">
                In Progress
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              <p className="text-lg font-bold text-emerald-700">
                {loading ? "—" : summary.resolved}
              </p>
              <p className="text-[11px] font-medium text-slate-500">Resolved</p>
            </div>
          </div>

          {/* Compact Legend */}
          <IssueStatusLegend variant="compact" />

          {/* Primary CTA */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              to="/map"
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-1 transition-colors"
            >
              <span>View Full Map</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            {!loading && summary.total > 0 && (
              <span className="text-xs text-slate-500">
                Showing {Math.min(issues.length, summary.total)} of{" "}
                {summary.total} public{" "}
                {summary.total === 1 ? "issue" : "issues"}
              </span>
            )}
          </div>
        </div>

        {/* Interactive Map Preview */}
        <div className="lg:col-span-7">
          {!hasIntersected ? (
            <div
              role="status"
              aria-label="Neighbourhood map preview placeholder"
              className="flex h-72 sm:h-80 lg:h-[360px] flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-100 p-6 text-center animate-pulse"
            >
              <MapPin
                className="h-8 w-8 text-slate-300 mb-2"
                aria-hidden="true"
              />
              <p className="text-sm font-medium text-slate-500">
                Preparing live neighbourhood map preview...
              </p>
            </div>
          ) : error ? (
            <div className="flex h-72 sm:h-80 lg:h-[360px] flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50 p-6 text-center">
              <MapPin
                className="h-8 w-8 text-slate-400 mb-2"
                aria-hidden="true"
              />
              <p className="text-sm font-semibold text-slate-800">{error}</p>
              <p className="mt-1 max-w-sm text-xs text-slate-500">
                You can still open the full neighbourhood map or retry loading
                the preview.
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={retry}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Retry</span>
                </button>
                <Link
                  to="/map"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  <span>View Full Map</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </div>
          ) : (
            <IssueMap
              issues={issues}
              selectedIssueId={effectiveSelectedIssueId}
              onSelectIssue={(issue) =>
                setSelectedIssueId(issue ? issue.id : null)
              }
              mode="preview"
              mapElementId="janfix-homepage-preview-map"
              loading={loading}
              showFloatingPreview={true}
              emptyTitle="No public issues pinned yet"
              emptyDescription="Public civic issues with confirmed coordinates will appear here."
            />
          )}
        </div>
      </div>
    </section>
  );
};

export default HomepageMapPreview;
