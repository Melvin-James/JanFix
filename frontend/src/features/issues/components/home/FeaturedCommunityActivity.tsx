import React, { useCallback, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Calendar,
  MapPin,
  RefreshCw,
  Sparkles,
  Tag,
  Users,
} from "lucide-react";
import { getCommunityActivities } from "../../services/issueService";
import type { Issue } from "../../types/issue";
import { selectFeaturedCommunityActivity } from "../../utils/featuredActivitySelector";
import { formatPublicLocation } from "../../utils/mapCoordinates";
import {
  formatDate,
  formatDateOnly,
  formatScheduledDateTime,
} from "../../../../utils/date";
import { IssueStatusChip } from "../IssueStatusChip";
import { useIntersectionObserver } from "../../../../hooks/useIntersectionObserver";
import { useDeferredFetch } from "../../../../hooks/useDeferredFetch";

export interface FeaturedCommunityActivityProps {
  refreshTrigger?: number;
}

export const FeaturedCommunityActivity: React.FC<
  FeaturedCommunityActivityProps
> = ({ refreshTrigger = 0 }) => {
  const [imageError, setImageError] = useState<boolean>(false);
  const { ref: sectionRef, hasIntersected } =
    useIntersectionObserver<HTMLElement>();

  const fetchFeaturedActivity = useCallback(async (signal: AbortSignal) => {
    const response = await getCommunityActivities(
      {
        page: 1,
        pageSize: 10,
        visibility: "PUBLIC",
      },
      signal
    );
    return selectFeaturedCommunityActivity(response.issues ?? []);
  }, []);

  const handleSuccess = useCallback(() => {
    setImageError(false);
  }, []);

  const {
    data: activity,
    loading,
    error,
    retry,
  } = useDeferredFetch<Issue | null>({
    enabled: hasIntersected,
    fetcher: fetchFeaturedActivity,
    initialData: null,
    refreshTrigger,
    errorMessage: "Unable to load featured community activity right now.",
    onSuccess: handleSuccess,
  });

  if (!hasIntersected || loading) {
    return (
      <section
        ref={sectionRef}
        aria-label="Loading featured community activity"
        className="space-y-4"
      >
        <div className="h-7 w-64 animate-pulse rounded bg-slate-200" />
        <div className="h-64 w-full animate-pulse rounded-2xl border border-slate-200 bg-white" />
      </section>
    );
  }

  if (error) {
    return (
      <section
        ref={sectionRef}
        aria-label="Featured community activity error"
        className="rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xs"
      >
        <p className="text-sm font-semibold text-slate-800">{error}</p>
        <button
          type="button"
          onClick={retry}
          className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Retry</span>
        </button>
      </section>
    );
  }

  // Hide cleanly when no eligible public community activity exists
  if (!activity) {
    return null;
  }

  const imageUrl =
    !imageError && activity.images && activity.images.length > 0
      ? activity.images[0]?.url
      : undefined;

  const locationLabel = formatPublicLocation(activity.location);

  let dateDisplay: string | null = null;
  if (activity.executionDetails?.activeSchedule?.scheduledStartAt) {
    dateDisplay = `Scheduled ${formatScheduledDateTime(
      activity.executionDetails.activeSchedule.scheduledStartAt
    )}`;
  } else if (activity.executionDetails?.expectedStartDate) {
    dateDisplay = `Expected start ${formatDateOnly(
      activity.executionDetails.expectedStartDate
    )}`;
  } else if (activity.createdAt) {
    const formatted = formatDate(activity.createdAt);
    if (formatted) {
      dateDisplay = `Posted ${formatted}`;
    }
  }

  const hasParticipants =
    typeof activity.communityParticipantCount === "number";

  return (
    <section aria-label="Featured Community Activity" className="space-y-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">
            Featured Community Activity
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Join an active citizen-supported project in your area.
          </p>
        </div>
        <Link
          to="/community-activities"
          className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-700 hover:text-emerald-800 hover:underline shrink-0"
        >
          <span>Explore All Activities</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>

      <article className="grid overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm md:grid-cols-12">
        {/* Visual column */}
        <div className="relative min-h-[220px] bg-slate-100 md:col-span-5">
          {imageUrl ? (
            <img
              src={imageUrl}
              alt={activity.title}
              onError={() => setImageError(true)}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full min-h-[220px] flex-col items-center justify-center bg-slate-100 px-6 py-10 text-center text-slate-500">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
                <Users className="h-7 w-7" aria-hidden="true" />
              </div>
              <p className="mt-3 text-sm font-semibold text-slate-700">
                {activity.categoryName || "Civic Community Activity"}
              </p>
              <p className="mt-1 text-xs text-slate-500">{locationLabel}</p>
            </div>
          )}
        </div>

        {/* Editorial details column */}
        <div className="flex flex-col justify-between p-6 sm:p-8 md:col-span-7">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                <span>Community Activity</span>
              </span>
              <IssueStatusChip status={activity.status} variant="compact" />
              {activity.categoryName && (
                <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700">
                  <Tag className="h-3 w-3 text-slate-500" aria-hidden="true" />
                  <span>{activity.categoryName}</span>
                </span>
              )}
            </div>

            <h3 className="mt-4 text-xl font-bold text-slate-900">
              {activity.title}
            </h3>

            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <MapPin
                  className="h-4 w-4 text-slate-400 shrink-0"
                  aria-hidden="true"
                />
                <span>{locationLabel}</span>
              </span>

              {dateDisplay && (
                <span className="inline-flex items-center gap-1.5">
                  <Calendar
                    className="h-4 w-4 text-slate-400 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{dateDisplay}</span>
                </span>
              )}

              {hasParticipants && (
                <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
                  <Users
                    className="h-4 w-4 text-emerald-600 shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    {activity.communityParticipantCount}{" "}
                    {activity.communityParticipantCount === 1
                      ? "participant registered"
                      : "participants registered"}
                  </span>
                </span>
              )}
            </div>

            {activity.description && (
              <p className="mt-4 text-sm leading-relaxed text-slate-600 line-clamp-3">
                {activity.description}
              </p>
            )}
          </div>

          <div className="mt-6 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <Link
              to={`/issues/${activity.id}`}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:ring-offset-1 transition-colors"
            >
              <span>View Activity</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </article>
    </section>
  );
};

export default FeaturedCommunityActivity;
