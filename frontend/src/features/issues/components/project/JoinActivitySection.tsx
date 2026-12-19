import React, { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import {
  Users,
  Calendar,
  Clock,
  HandHeart,
  CheckCircle2,
  MessageSquare,
  AlertCircle,
} from "lucide-react";
import type { Issue, CommunityActivityStatus, CommunityActivityRegistrationResult } from "../../types/issue";
import { getCommunityActivityStatus } from "../../services/issueService";
import { useAuthStore } from "../../../../store/authStore";
import { hasRole } from "../../../../utils/auth";
import {
  getClosedRegistrationNotice,
  isCommunityActivityRegistrationOpenForIssue,
} from "../../utils/communityActivityEligibility";
import { RegisterActivityModal } from "../activity/RegisterActivityModal";
import { RegistrationSuccessModal } from "../activity/RegistrationSuccessModal";

export interface JoinActivitySectionProps {
  issue: Issue;
  onRefresh?: () => void;
  compact?: boolean;
}

export const JoinActivitySection: React.FC<JoinActivitySectionProps> = ({
  issue,
  onRefresh,
  compact = false,
}) => {
  const proposal = issue.selectedProposal;
  const initialCapacity = proposal?.ngoDetails?.expectedParticipants ?? 0;
  const initialChatRequired = Boolean(proposal?.ngoDetails?.requiresCommunityChat);
  const estimatedHours = proposal?.estimatedDurationHours;

  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const activeMode = useAuthStore((state) => state.activeMode);
  const isBlockedFromCitizenActivity = Boolean(
    user && (hasRole(user, "ADMIN") || activeMode !== "USER")
  );
  const [statusData, setStatusData] = useState<CommunityActivityStatus | null>(null);
  const [isLoadingStatus, setIsLoadingStatus] = useState<boolean>(
    Boolean(issue.isCommunityIssue && !isBlockedFromCitizenActivity)
  );
  const [statusError, setStatusError] = useState<string | null>(null);

  // Modals state
  const [isRegisterModalOpen, setIsRegisterModalOpen] = useState(false);
  const [isSuccessModalOpen, setIsSuccessModalOpen] = useState(false);

  const fetchStatus = useCallback(async () => {
    if (!issue.isCommunityIssue || isBlockedFromCitizenActivity) {
      setIsLoadingStatus(false);
      return;
    }
    setIsLoadingStatus(true);
    setStatusError(null);
    try {
      const res = await getCommunityActivityStatus(issue.id);
      setStatusData(res.status);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        (err instanceof Error ? err.message : "Failed to load registration status");
      console.error("Failed to load community activity status", err);
      setStatusError(msg);
    } finally {
      setIsLoadingStatus(false);
    }
  }, [issue.id, issue.isCommunityIssue, isBlockedFromCitizenActivity]);

  useEffect(() => {
    fetchStatus();
  }, [
    fetchStatus,
    issue.status,
    issue.executionDetails?.executionStatus,
    issue.executionDetails?.actualStartedAt,
    issue.communityParticipantCount,
  ]);

  // Only render when isCommunityIssue is true and user is eligible for citizen participation
  if (!issue.isCommunityIssue || isBlockedFromCitizenActivity) {
    return null;
  }

  const maxCapacity = statusData?.maxCapacity || initialCapacity;
  const currentParticipants =
    statusData?.currentParticipants ?? issue.communityParticipantCount ?? 0;
  const remainingSlots =
    statusData !== null
      ? statusData.remainingSlots
      : Math.max(0, maxCapacity - currentParticipants);
  const isJoined = Boolean(statusData?.isRegistered);
  const requiresCommunityChat =
    statusData?.requiresCommunityChat !== undefined
      ? statusData.requiresCommunityChat
      : initialChatRequired;

  const isStatusEligible = isCommunityActivityRegistrationOpenForIssue(issue);
  const isFull = maxCapacity > 0 && currentParticipants >= maxCapacity;
  const isClosedByLifecycle =
    !isStatusEligible ||
    (statusData !== null && !statusData.isRegistrationOpen && !isFull);
  const canRegister =
    !isLoadingStatus &&
    !statusError &&
    !isJoined &&
    !isClosedByLifecycle &&
    !isFull &&
    (statusData !== null ? statusData.isRegistrationOpen : maxCapacity > 0);
  const closedNotice = !isStatusEligible
    ? getClosedRegistrationNotice(issue.status, issue)
    : "Community activity registration is currently closed.";

  const percentFilled = maxCapacity > 0
    ? Math.min(100, Math.round((currentParticipants / maxCapacity) * 100))
    : 0;

  const handleRegistrationSuccess = (result: CommunityActivityRegistrationResult) => {
    setStatusData({
      isRegistered: true,
      currentParticipants: result.currentParticipants,
      maxCapacity: result.maxCapacity,
      remainingSlots: result.remainingSlots,
      isRegistrationOpen: result.isRegistrationOpen,
      requiresCommunityChat: result.requiresCommunityChat,
      registeredAt: result.registeredAt,
    });
    setIsRegisterModalOpen(false);
    setIsSuccessModalOpen(true);
    onRefresh?.();
  };

  const isChatPermittedStatus = [
    "FUNDRAISING",
    "GOAL_REACHED",
    "PLANNED",
    "ONGOING",
    "COMPLETED",
    "RESOLVED",
  ].includes(issue.status);
  const isChatReadOnlyHistory =
    issue.status === "RESOLVED" || issue.status === "COMPLETED";
  const showChatButton = requiresCommunityChat && isJoined && isChatPermittedStatus;

  const handleChatClick = () => {
    if (showChatButton) {
      navigate(`/community-activities/${issue.id}/chat`);
    }
  };

  return (
    <>
      <div className="rounded-2xl border border-emerald-200 bg-linear-to-br from-emerald-50/70 via-white to-teal-50/40 p-5 sm:p-6 shadow-xs space-y-5">
        {/* Top Header Row */}
        <div className="flex flex-col  gap-4 border-b border-emerald-100/90 pb-5">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs">
              <Users className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold text-slate-900">
                  Community Activity & Volunteering
                </h2>
              </div>
              
            </div>
          </div>

          {/* Action Area */}
          <div className="flex flex-col items-start gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {/* Conditional Chat Action: Shown to registered users; read-only history when resolved */}
              {showChatButton && (
                <button
                  type="button"
                  onClick={handleChatClick}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-white px-3.5 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50/80 hover:border-blue-300 transition-colors shadow-2xs cursor-pointer"
                  title={
                    isChatReadOnlyHistory
                      ? "View archived community chat history"
                      : "Open community activity chat"
                  }
                >
                  <MessageSquare className="h-3.5 w-3.5 text-blue-600" />
                  <span>{isChatReadOnlyHistory ? "View Chat History" : "Chat"}</span>
                </button>
              )}

              {/* Primary Participate Action */}
              {isJoined ? (
                <button
                  type="button"
                  disabled
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-100 border border-emerald-300 px-4 py-2 text-xs sm:text-sm font-semibold text-emerald-800 cursor-default shadow-2xs"
                >
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  <span>Registered</span>
                </button>
              ) : statusError ? (
                <button
                  type="button"
                  disabled
                  className="inline-flex items-center gap-2 rounded-xl bg-slate-100 border border-slate-200 px-4 py-2 text-xs sm:text-sm font-semibold text-slate-500 cursor-not-allowed shadow-2xs"
                >
                  <AlertCircle className="h-4 w-4 text-slate-400" />
                  <span>Registration Unavailable</span>
                </button>
              ) : isLoadingStatus && statusData === null ? (
                <button
                  type="button"
                  disabled
                  className="inline-flex items-center gap-2 rounded-xl bg-slate-100 border border-slate-200 px-4 py-2 text-xs sm:text-sm font-semibold text-slate-500 cursor-wait shadow-2xs"
                >
                  <span>Checking Availability...</span>
                </button>
              ) : isClosedByLifecycle ? (
                <button
                  type="button"
                  disabled
                  className="inline-flex items-center gap-2 rounded-xl bg-slate-100 border border-slate-200 px-4 py-2 text-xs sm:text-sm font-semibold text-slate-500 cursor-not-allowed shadow-2xs"
                  title={closedNotice}
                >
                  <AlertCircle className="h-4 w-4 text-slate-400" />
                  <span>Registration Closed</span>
                </button>
              ) : isFull ? (
                <button
                  type="button"
                  disabled
                  className="inline-flex items-center gap-2 rounded-xl bg-slate-100 border border-slate-200 px-4 py-2 text-xs sm:text-sm font-semibold text-slate-500 cursor-not-allowed shadow-2xs"
                  title="Participant capacity has been reached"
                >
                  <AlertCircle className="h-4 w-4 text-slate-400" />
                  <span>Registration Closed</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsRegisterModalOpen(true)}
                  disabled={!canRegister}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs sm:text-sm font-semibold text-white shadow-xs hover:bg-emerald-700 active:bg-emerald-800 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <HandHeart className="h-4 w-4" />
                  <span>Participate / Join</span>
                </button>
              )}
            </div>

            {/* Sub-label under action */}
            {isJoined ? (
              <span className="text-[11px] font-medium text-emerald-700">
                {issue.status === "RESOLVED" || issue.status === "COMPLETED"
                  ? "You participated in this community activity."
                  : "You're in! Check-in details shared before event."}
              </span>
            ) : statusError ? (
              <div role="alert" className="flex items-center gap-2 text-[11px] font-medium text-red-600">
                <span>{statusError}</span>
                <button
                  type="button"
                  onClick={() => {
                    void fetchStatus();
                  }}
                  className="underline hover:text-red-800 cursor-pointer"
                >
                  Retry
                </button>
              </div>
            ) : isLoadingStatus && statusData === null ? (
              <span className="text-[11px] font-medium text-slate-500">
                Checking registration availability...
              </span>
            ) : isClosedByLifecycle ? (
              <span className="text-[11px] font-medium text-slate-600">
                {closedNotice}
              </span>
            ) : isFull ? (
              <span className="text-[11px] font-medium text-amber-700">
                All {maxCapacity} volunteer slots are filled.
              </span>
            ) : (
              <span className="text-[11px] font-medium text-emerald-700">
                {remainingSlots} {remainingSlots === 1 ? "slot" : "slots"} remaining
              </span>
            )}
          </div>
        </div>

        {/* Capacity & Participant Progress Bar */}
        {maxCapacity > 0 && (
          <div className="rounded-xl border border-emerald-100/90 bg-white/90 p-4 shadow-2xs space-y-2.5">
            <div className="flex items-center justify-between text-xs sm:text-sm">
              <div className="flex items-center gap-2 font-semibold text-slate-800">
                <Users className="h-4 w-4 text-emerald-600" />
                <span>
                  {currentParticipants} / {maxCapacity} participants registered
                </span>
              </div>
              <span
                className={`font-bold text-xs ${
                  isClosedByLifecycle
                    ? "text-slate-600"
                    : isFull
                    ? "text-amber-700"
                    : "text-emerald-700"
                }`}
              >
                {isClosedByLifecycle
                  ? "Registration Closed"
                  : isFull
                  ? "Registration Full"
                  : `${remainingSlots} spots remaining`}
              </span>
            </div>

            {/* Visual Progress Meter */}
            <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  isFull
                    ? "bg-amber-500"
                    : percentFilled >= 80
                    ? "bg-emerald-500"
                    : "bg-emerald-600"
                }`}
                style={{ width: `${percentFilled}%` }}
              />
            </div>
          </div>
        )}

        {/* Overview Stats Cards */}
        <div className={`grid grid-cols-1 ${compact ? "gap-2.5" : "sm:grid-cols-3 gap-3.5"}`}>
          <div className="rounded-xl border border-emerald-100/80 bg-white/80 p-3.5 shadow-2xs">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
              <Users className="h-4 w-4 text-emerald-600" />
              <span>Target Volunteers</span>
            </div>
            <p className="mt-1 text-base font-bold text-slate-900">
              {maxCapacity ? `${maxCapacity} Volunteers` : "Open to All"}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">Authoritative NGO capacity</p>
          </div>

          <div className="rounded-xl border border-emerald-100/80 bg-white/80 p-3.5 shadow-2xs">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
              <Clock className="h-4 w-4 text-emerald-600" />
              <span>Estimated Duration</span>
            </div>
            <p className="mt-1 text-base font-bold text-slate-900">
              {estimatedHours ? `${estimatedHours} Hours` : "Half Day"}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">Hands-on community effort</p>
          </div>

          <div className="rounded-xl border border-emerald-100/80 bg-white/80 p-3.5 shadow-2xs">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
              <Calendar className="h-4 w-4 text-emerald-600" />
              <span>Execution Phase</span>
            </div>
            <p className="mt-1 text-base font-bold text-slate-900">{issue.status}</p>
            <p className="text-[11px] text-slate-500 mt-0.5">Current project status</p>
          </div>
        </div>

        {/* Informational Callout */}
        {/* <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200/60 bg-emerald-50/50 p-3 text-xs text-emerald-800">
          <Info className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
          <p className="leading-relaxed">
            <strong>Community Volunteers Notice:</strong> On-site coordination details, task assignments, and volunteer check-in schedules will be published once the project transitions into execution. Stay tuned for updates!
          </p>
        </div> */}
      </div>

      {/* Modals */}
      <RegisterActivityModal
        isOpen={isRegisterModalOpen}
        onClose={() => setIsRegisterModalOpen(false)}
        issueId={issue.id}
        issueTitle={issue.title}
        onSuccess={handleRegistrationSuccess}
        onRegistrationError={() => {
          void fetchStatus();
          onRefresh?.();
        }}
      />

      <RegistrationSuccessModal
        isOpen={isSuccessModalOpen}
        onClose={() => setIsSuccessModalOpen(false)}
        issueId={issue.id}
        activityTitle={issue.title}
        requiresCommunityChat={requiresCommunityChat && isChatPermittedStatus}
        participantCount={statusData?.currentParticipants}
        maxCapacity={maxCapacity}
      />
    </>
  );
};

export default JoinActivitySection;
