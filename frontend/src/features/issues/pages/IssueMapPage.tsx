import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Calendar,
  MapPin,
  RotateCcw,
  Tag,
  Users,
} from "lucide-react";
import MainLayout from "../../../layouts/MainLayout";
import { SearchBar } from "../../../components/UI/SearchBar";
import { FilterSelect } from "../../../components/UI/FilterSelect";
import { LoadingState } from "../../../components/UI/LoadingState";
import { ErrorState } from "../../../components/UI/ErrorState";
import type { Category } from "../../admin/types/Category";
import {
  getActiveIssueCategories,
  getPublicMapIssues,
} from "../services/issueService";
import type {
  PublicMapIssue,
  PublicMapStatusGroup,
  PublicMapSummary,
} from "../types/issue";
import {
  filterPublicMapIssues,
  PUBLIC_STATUS_GROUP_DEFINITIONS,
} from "../utils/issueStatusPresentation";
import {
  filterMappablePublicIssues,
  formatPublicLocation,
} from "../utils/mapCoordinates";
import { formatDate } from "../../../utils/date";
import { IssueStatusChip } from "../components/IssueStatusChip";
import { IssueStatusLegend } from "../components/IssueStatusLegend";
import { IssueMap } from "../components/map/IssueMap";
import { IssueMapSummaryCards } from "../components/map/IssueMapSummaryCards";

const EMPTY_SUMMARY: PublicMapSummary = {
  total: 0,
  reported: 0,
  verified: 0,
  inProgress: 0,
  resolved: 0,
};

const STATUS_FILTER_OPTIONS: Array<{
  value: PublicMapStatusGroup | "ALL";
  label: string;
}> = [
  { value: "ALL", label: "All Statuses" },
  { value: "REPORTED", label: PUBLIC_STATUS_GROUP_DEFINITIONS.REPORTED.label },
  { value: "VERIFIED", label: PUBLIC_STATUS_GROUP_DEFINITIONS.VERIFIED.label },
  {
    value: "IN_PROGRESS",
    label: PUBLIC_STATUS_GROUP_DEFINITIONS.IN_PROGRESS.label,
  },
  { value: "RESOLVED", label: PUBLIC_STATUS_GROUP_DEFINITIONS.RESOLVED.label },
];

export const IssueMapPage: React.FC = () => {
  const [rawIssues, setRawIssues] = useState<PublicMapIssue[]>([]);
  const [summary, setSummary] = useState<PublicMapSummary>(EMPTY_SUMMARY);
  const [categories, setCategories] = useState<Category[]>([]);

  const [selectedStatusGroup, setSelectedStatusGroup] = useState<
    PublicMapStatusGroup | "ALL"
  >("ALL");
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedIssueId, setSelectedIssueId] = useState<string | null>(null);

  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>("");
  const requestSeqRef = useRef<number>(0);

  // Load active categories once for category filtering
  useEffect(() => {
    let isMounted = true;
    getActiveIssueCategories()
      .then((cats) => {
        if (isMounted) setCategories(cats);
      })
      .catch((err) => {
        console.error("Failed to load categories for map filter", err);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const loadMapIssues = useCallback(async () => {
    const seq = ++requestSeqRef.current;
    setLoading(true);
    setError("");

    try {
      const response = await getPublicMapIssues({
        limit: 300,
        statusGroup: selectedStatusGroup,
        category: selectedCategoryId === "ALL" ? undefined : selectedCategoryId,
      });
      if (seq !== requestSeqRef.current) return;

      setRawIssues(Array.isArray(response.issues) ? response.issues : []);
      setSummary(response.summary ?? EMPTY_SUMMARY);
    } catch (err: unknown) {
      if (seq !== requestSeqRef.current) return;
      console.error("Failed to load public map issues", err);
      setError("Unable to load neighbourhood map issues. Please try again.");
    } finally {
      if (seq === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, [selectedStatusGroup, selectedCategoryId]);

  useEffect(() => {
    loadMapIssues();
  }, [loadMapIssues]);

  // Apply client-side defense-in-depth status, coordinate & search filtering
  const filteredIssues = useMemo(() => {
    const filtered = filterPublicMapIssues(rawIssues, {
      statusGroup: selectedStatusGroup,
      categoryId: selectedCategoryId,
      search: searchQuery,
    });
    return filterMappablePublicIssues(filtered);
  }, [rawIssues, selectedStatusGroup, selectedCategoryId, searchQuery]);

  // Clear selection if selected issue is no longer in filtered results
  useEffect(() => {
    if (
      selectedIssueId &&
      !filteredIssues.some((issue) => issue.id === selectedIssueId)
    ) {
      setSelectedIssueId(null);
    }
  }, [filteredIssues, selectedIssueId]);

  const hasActiveFilters = Boolean(
    selectedStatusGroup !== "ALL" ||
      selectedCategoryId !== "ALL" ||
      searchQuery.trim().length > 0
  );

  const handleResetFilters = () => {
    setSelectedStatusGroup("ALL");
    setSelectedCategoryId("ALL");
    setSearchQuery("");
    setSelectedIssueId(null);
  };

  const categoryOptions = useMemo(
    () => [
      { value: "ALL", label: "All Categories" },
      ...categories.map((cat) => ({ value: cat.id, label: cat.name })),
    ],
    [categories]
  );

  return (
    <MainLayout>
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {/* Page Heading */}
        <header className="flex flex-col gap-3 border-b border-slate-200 pb-6 md:flex-row md:items-end md:justify-between">
          <div className="space-y-1.5">
            <h1 className="text-3xl font-bold tracking-tight text-slate-900">
              Explore Your Neighbourhood
            </h1>
            <p className="max-w-2xl text-sm text-slate-600">
              Discover reported civic issues, follow their progress and see how
              your community is improving.
            </p>
          </div>

          <div
            aria-label="Compact public map status summary"
            className="flex flex-wrap items-center gap-2 text-xs text-slate-600"
          >
            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 font-medium shadow-2xs">
              <MapPin className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
              <span>
                {loading
                  ? "Updating map..."
                  : `${summary.total} public ${
                      summary.total === 1 ? "issue" : "issues"
                    } mapped`}
              </span>
            </span>
            {!loading && summary.inProgress > 0 && (
              <span className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 font-medium text-indigo-800">
                {summary.inProgress} in progress
              </span>
            )}
            {!loading && summary.resolved > 0 && (
              <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 font-medium text-emerald-800">
                {summary.resolved} resolved
              </span>
            )}
          </div>
        </header>

        {/* Summary Cards */}
        <IssueMapSummaryCards
          summary={summary}
          activeGroup={selectedStatusGroup}
          onSelectGroup={(group) => setSelectedStatusGroup(group)}
          loading={loading}
        />

        {/* Map Filters Toolbar */}
        <section
          aria-label="Map filters"
          className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Status Filter Pills */}
            <div
              role="group"
              aria-label="Filter by issue status"
              className="flex flex-wrap items-center gap-2"
            >
              {STATUS_FILTER_OPTIONS.map((opt) => {
                const isActive = selectedStatusGroup === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => setSelectedStatusGroup(opt.value)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                      isActive
                        ? "bg-slate-900 text-white shadow-2xs"
                        : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-blue-600 hover:bg-blue-50 cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear Filters</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
            <div className="md:col-span-7">
              <SearchBar
                value={searchQuery}
                onChange={setSearchQuery}
                placeholder="Search public issues by title, locality, or city..."
                className="bg-slate-50/50"
              />
            </div>

            <div className="md:col-span-5">
              <FilterSelect
                value={selectedCategoryId}
                onChange={(val) => setSelectedCategoryId(val)}
                options={categoryOptions}
                className="w-full"
              />
            </div>
          </div>
        </section>

        {/* Error Banner */}
        {error && (
          <div className="rounded-xl border border-red-200 bg-white p-6 text-center shadow-2xs space-y-3">
            <ErrorState message={error} className="p-0!" />
            <button
              type="button"
              onClick={loadMapIssues}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Retry</span>
            </button>
          </div>
        )}

        {/* Map & Synchronized Issue List Split Layout */}
        {!error && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
            {/* Primary Interactive Map */}
            <div className="lg:col-span-8">
              <IssueMap
                issues={filteredIssues}
                selectedIssueId={selectedIssueId}
                onSelectIssue={(issue) =>
                  setSelectedIssueId(issue ? issue.id : null)
                }
                mode="full"
                mapElementId="janfix-full-neighbourhood-map"
                loading={loading}
                showFloatingPreview={true}
                emptyTitle={
                  hasActiveFilters
                    ? "No issues match your selected filters"
                    : "No public civic issues mapped yet"
                }
                emptyDescription={
                  hasActiveFilters
                    ? "Try clearing your status, category, or search filters to view all mapped neighbourhood reports."
                    : "Public civic issues with confirmed coordinates will appear here as citizens submit reports."
                }
              />
            </div>

            {/* Synchronized Issue List Panel */}
            <aside
              aria-label="Public issues list"
              className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs lg:col-span-4 lg:h-[600px]"
            >
              <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Public Issues
                  </h2>
                  <p className="text-xs text-slate-500">
                    {loading
                      ? "Loading issues..."
                      : `Showing ${filteredIssues.length} mapped ${
                          filteredIssues.length === 1 ? "issue" : "issues"
                        }`}
                  </p>
                </div>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
                  >
                    Reset
                  </button>
                )}
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-slate-100 max-h-[420px] lg:max-h-none">
                {loading && filteredIssues.length === 0 ? (
                  <LoadingState
                    message="Loading public issues..."
                    className="min-h-[260px]!"
                  />
                ) : filteredIssues.length === 0 ? (
                  <div className="p-8 text-center space-y-3">
                    <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-500">
                      <MapPin className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {hasActiveFilters
                          ? "No matching public issues"
                          : "No public issues yet"}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {hasActiveFilters
                          ? "Adjust or reset filters to see other civic issues."
                          : "Check back soon as neighbours report local issues."}
                      </p>
                    </div>
                    {hasActiveFilters && (
                      <button
                        type="button"
                        onClick={handleResetFilters}
                        className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        Clear Filters
                      </button>
                    )}
                  </div>
                ) : (
                  filteredIssues.map((issue) => {
                    const isSelected = issue.id === selectedIssueId;
                    const locationLabel = formatPublicLocation(issue.location);
                    const reportedDate = issue.createdAt
                      ? formatDate(issue.createdAt)
                      : "";

                    return (
                      <div
                        key={issue.id}
                        className={`p-4 transition-colors ${
                          isSelected
                            ? "bg-blue-50/70 border-l-4 border-l-blue-600"
                            : "hover:bg-slate-50"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedIssueId(isSelected ? null : issue.id)
                          }
                          aria-pressed={isSelected}
                          className="w-full text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-md cursor-pointer"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <IssueStatusChip
                              status={issue.status}
                              variant="compact"
                            />
                            {issue.isCommunityIssue && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                                <Users className="h-2.5 w-2.5" aria-hidden="true" />
                                <span>Activity</span>
                              </span>
                            )}
                          </div>

                          <h3 className="mt-2 text-sm font-semibold text-slate-900 line-clamp-2">
                            {issue.title}
                          </h3>

                          <div className="mt-2 space-y-1 text-xs text-slate-500">
                            <div className="flex items-center gap-1.5">
                              <Tag
                                className="h-3.5 w-3.5 shrink-0 text-blue-600"
                                aria-hidden="true"
                              />
                              <span className="truncate font-medium text-slate-700">
                                {issue.categoryName}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <MapPin
                                className="h-3.5 w-3.5 shrink-0 text-slate-400"
                                aria-hidden="true"
                              />
                              <span className="truncate">{locationLabel}</span>
                            </div>
                            {reportedDate && (
                              <div className="flex items-center gap-1.5">
                                <Calendar
                                  className="h-3.5 w-3.5 shrink-0 text-slate-400"
                                  aria-hidden="true"
                                />
                                <span>Reported {reportedDate}</span>
                              </div>
                            )}
                          </div>
                        </button>

                        <div className="mt-3 flex items-center justify-between">
                          <button
                            type="button"
                            onClick={() => setSelectedIssueId(issue.id)}
                            className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                          >
                            {isSelected ? "Focused on map" : "Focus on map"}
                          </button>
                          <Link
                            to={`/issues/${issue.id}`}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 hover:underline"
                          >
                            <span>View Issue</span>
                            <ArrowRight className="h-3 w-3" aria-hidden="true" />
                          </Link>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </aside>
          </div>
        )}

        {/* Status Legend */}
        <IssueStatusLegend
          variant="full"
          activeGroup={selectedStatusGroup}
          onSelectGroup={(group) => setSelectedStatusGroup(group)}
        />
      </div>
    </MainLayout>
  );
};

export default IssueMapPage;
