import React, { useEffect, useRef, useState, useCallback } from "react";
import { ThumbsUp, Loader2 } from "lucide-react";
import type { Issue } from "../types/issue";
import { useAuthStore } from "../../../store/authStore";
import {
  addIssueUpvote,
  removeIssueUpvote,
  getIssueUpvoteStatus,
} from "../services/issueService";
import { isIssueInteractionOpen } from "../utils/issueEligibility";
import { isRequestCanceled } from "../../../hooks/useDeferredFetch";

export interface IssueVoteButtonProps {
  issue: Issue;
  size?: "sm" | "md" | "lg";
  showLabel?: boolean;
  className?: string;
  onVoteChange?: (hasUpvoted: boolean, newCount: number) => void;
}

export const IssueVoteButton: React.FC<IssueVoteButtonProps> = ({
  issue,
  size = "md",
  showLabel = true,
  className = "",
  onVoteChange,
}) => {
  const user = useAuthStore((state) => state.user);
  const currentUserId = user?.id ?? null;

  const hasSuppliedVoteData =
    typeof issue.upvoteCount === "number" &&
    Number.isFinite(issue.upvoteCount) &&
    typeof issue.hasUpvoted === "boolean";

  const [hasUpvoted, setHasUpvoted] = useState<boolean>(() =>
    hasSuppliedVoteData ? Boolean(issue.hasUpvoted) : false
  );
  const [upvoteCount, setUpvoteCount] = useState<number>(() =>
    hasSuppliedVoteData ? Math.max(0, issue.upvoteCount ?? 0) : 0
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isMountedRef = useRef(true);
  const lastAuthUserIdRef = useRef<string | null>(currentUserId);
  const staleIssueRef = useRef<Issue | null>(null);
  const prevPropSnapshotRef = useRef<{
    issueId: string;
    upvoteCount?: number;
    hasUpvoted?: boolean;
  } | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Check ownership
  const isOwner = Boolean(user?.id && issue.createdBy && user.id === issue.createdBy);

  // Check 24-hour interaction deadline
  const isInteractionOpen = isIssueInteractionOpen(issue.createdAt);

  // Sync supplied vote state or fall back to individual status lookup when absent / user switched
  useEffect(() => {
    if (!issue.id) return;

    const authUserChanged = lastAuthUserIdRef.current !== currentUserId;
    if (authUserChanged) {
      lastAuthUserIdRef.current = currentUserId;
      staleIssueRef.current = issue;
      setHasUpvoted(false);
      setErrorMessage(null);
    }

    const recoveredFromStaleAuth =
      staleIssueRef.current !== null && staleIssueRef.current !== issue;
    if (recoveredFromStaleAuth) {
      staleIssueRef.current = null;
    }

    const prevSnapshot = prevPropSnapshotRef.current;
    const propFieldsChanged =
      !prevSnapshot ||
      prevSnapshot.issueId !== issue.id ||
      prevSnapshot.upvoteCount !== issue.upvoteCount ||
      prevSnapshot.hasUpvoted !== issue.hasUpvoted;

    prevPropSnapshotRef.current = {
      issueId: issue.id,
      upvoteCount: issue.upvoteCount,
      hasUpvoted: issue.hasUpvoted,
    };

    const isStaleSuppliedIssue = staleIssueRef.current === issue;

    if (hasSuppliedVoteData && !isStaleSuppliedIssue) {
      if (propFieldsChanged || recoveredFromStaleAuth) {
        setHasUpvoted(Boolean(issue.hasUpvoted));
        setUpvoteCount(Math.max(0, issue.upvoteCount ?? 0));
      }
      return;
    }

    if (!currentUserId) {
      setHasUpvoted(false);
      if (hasSuppliedVoteData && propFieldsChanged) {
        setUpvoteCount(Math.max(0, issue.upvoteCount ?? 0));
      }
      return;
    }

    const controller = new AbortController();

    getIssueUpvoteStatus(issue.id, controller.signal)
      .then((data) => {
        if (!isMountedRef.current || controller.signal.aborted) return;
        setHasUpvoted(Boolean(data.hasUpvoted));
        setUpvoteCount(data.upvoteCount ?? 0);
      })
      .catch((err: unknown) => {
        if (
          !isMountedRef.current ||
          controller.signal.aborted ||
          isRequestCanceled(err)
        ) {
          return;
        }
        // If unauthenticated or private issue without permission, fail silently for status
        console.debug("Failed to fetch initial upvote status:", err);
      });

    return () => {
      controller.abort();
    };
  }, [issue, hasSuppliedVoteData, currentUserId]);

  const handleVoteToggle = useCallback(
    async (e: React.MouseEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      e.preventDefault();

      if (!user) {
        setErrorMessage("Please log in to upvote issues");
        return;
      }

      if (isOwner) {
        setErrorMessage("You cannot upvote your own issue");
        return;
      }

      if (!isInteractionOpen && !hasUpvoted) {
        setErrorMessage("The community voting period has ended");
        return;
      }

      if (isSubmitting) return;

      const prevHasUpvoted = hasUpvoted;
      const prevCount = upvoteCount;
      const nextHasUpvoted = !prevHasUpvoted;
      const nextCount = Math.max(0, prevCount + (nextHasUpvoted ? 1 : -1));

      setIsSubmitting(true);
      setErrorMessage(null);
      setHasUpvoted(nextHasUpvoted);
      setUpvoteCount(nextCount);

      try {
        const response = prevHasUpvoted
          ? await removeIssueUpvote(issue.id)
          : await addIssueUpvote(issue.id);

        if (!isMountedRef.current) return;

        const resolvedHasUpvoted = Boolean(response.hasUpvoted);
        const resolvedCount = response.upvoteCount;

        setHasUpvoted(resolvedHasUpvoted);
        setUpvoteCount(resolvedCount);
        onVoteChange?.(resolvedHasUpvoted, resolvedCount);
      } catch (err: unknown) {
        if (!isMountedRef.current) return;
        const serverMsg =
          (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
          "Failed to update vote. Please try again.";
        setErrorMessage(serverMsg);
        setHasUpvoted(prevHasUpvoted);
        setUpvoteCount(prevCount);
      } finally {
        if (isMountedRef.current) {
          setIsSubmitting(false);
        }
      }
    },
    [user, isOwner, isInteractionOpen, hasUpvoted, isSubmitting, upvoteCount, issue.id, onVoteChange]
  );

  // Compute disabled state and descriptive tooltip
  let isDisabled = isSubmitting;
  let tooltipText = hasUpvoted ? "Remove your upvote" : "Upvote this civic issue";

  if (!user) {
    tooltipText = "Log in to upvote";
  } else if (isOwner) {
    isDisabled = true;
    tooltipText = "You cannot upvote your own issue";
  } else if (!isInteractionOpen && !hasUpvoted) {
    isDisabled = true;
    tooltipText = "The voting period has ended";
  } else if (!isInteractionOpen && hasUpvoted) {
    tooltipText = "Voting period closed, but you can remove your upvote";
  }

  // Size variations
  const sizeStyles = {
    sm: "px-2 py-1 text-xs gap-1.5",
    md: "px-3 py-1.5 text-sm gap-2",
    lg: "px-4 py-2 text-base gap-2.5",
  }[size];

  const iconSizes = {
    sm: "h-3.5 w-3.5",
    md: "h-4 w-4",
    lg: "h-5 w-5",
  }[size];

  // Visual states
  const activeStyles = hasUpvoted
    ? "bg-blue-50 text-blue-700 border-blue-300 shadow-xs ring-1 ring-blue-500/20"
    : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50 hover:border-slate-300";

  const disabledStyles = isDisabled
    ? "opacity-60 cursor-not-allowed hover:bg-white hover:border-slate-200"
    : "cursor-pointer active:scale-95";

  return (
    <div className="relative inline-flex items-center">
      <button
        type="button"
        disabled={isDisabled}
        onClick={handleVoteToggle}
        title={tooltipText}
        aria-label={`${tooltipText}. Current count: ${upvoteCount}`}
        aria-pressed={hasUpvoted}
        className={`inline-flex items-center justify-center font-medium rounded-lg border transition-all duration-150 select-none focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-1 ${sizeStyles} ${activeStyles} ${disabledStyles} ${className}`.trim()}
      >
        {isSubmitting ? (
          <Loader2 className={`${iconSizes} animate-spin text-blue-600`} />
        ) : (
          <ThumbsUp
            className={`${iconSizes} transition-transform ${
              hasUpvoted ? "fill-blue-600 text-blue-600 scale-105" : "text-slate-500"
            }`}
          />
        )}
        <span className="font-semibold tabular-nums">{upvoteCount}</span>
        {showLabel && (
          <span className="hidden sm:inline text-xs font-normal opacity-90">
            {hasUpvoted ? "Upvoted" : "Upvote"}
          </span>
        )}
      </button>

      {/* Ephemeral inline error notification */}
      {errorMessage && (
        <div
          role="alert"
          className="absolute bottom-full left-0 mb-1 z-30 whitespace-nowrap rounded-md bg-slate-900 px-2.5 py-1 text-xs text-white shadow-lg animate-in fade-in"
        >
          {errorMessage}
        </div>
      )}
    </div>
  );
};

export default IssueVoteButton;
