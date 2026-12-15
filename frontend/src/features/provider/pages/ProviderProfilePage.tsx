import { useCallback, useEffect, useRef, useState } from "react";
import {
  Briefcase,
  Building2,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Landmark,
  RefreshCw,
  User,
  Users,
} from "lucide-react";
import ProviderLayout from "../components/workspace/ProviderLayout";
import ProviderIdentitySection from "../components/ProviderIdentitySection";
import ProviderOrganizationSection from "../components/ProviderOrganizationSection";
import ProviderWorkPreferencesSection from "../components/ProviderWorkPreferencesSection";
import ProviderDocumentsSection from "../components/ProviderDocumentsSection";
import ProviderStatusSection from "../components/ProviderStatusSection";
import { DetailSection } from "../../../components/UI/DetailSection";
import { DetailField } from "../../../components/UI/DetailField";
import { StatusBadge } from "../../../components/UI/StatusBadge";
import { LoadingState } from "../../../components/UI/LoadingState";
import { ErrorState } from "../../../components/UI/ErrorState";
import { getProviderProfile } from "../services/providerService";
import type { ProviderProfileResponse } from "../types/providerProfile";
import { useAuthStore } from "../../../store/authStore";
import { formatDate } from "../../../utils/date";

function formatProviderTypeLabel(providerType?: string | null): string | undefined {
  switch (providerType) {
    case "INDIVIDUAL":
      return "Individual";
    case "VOLUNTEER_GROUP":
      return "Volunteer Group";
    case "NGO":
      return "NGO";
    default:
      return providerType ?? undefined;
  }
}

export function ProviderProfilePage() {
  const hasPayoutDetails = useAuthStore(
    (state) => state.user?.providerAccess?.hasPayoutDetails
  );

  const [profile, setProfile] = useState<ProviderProfileResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [avatarLoadError, setAvatarLoadError] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const seqRef = useRef(0);

  const fetchProfile = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++seqRef.current;

    try {
      setLoading(true);
      setError(null);
      setAvatarLoadError(false);

      const response = await getProviderProfile(controller.signal);
      if (seqRef.current !== seq) return;

      if (!response.success || !response.data?.profile) {
        setError("Unable to load provider profile.");
        return;
      }

      setProfile(response.data.profile);
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === "CanceledError") return;
      if ((err as { name?: string })?.name === "AbortError") return;
      if (seqRef.current !== seq) return;

      const message =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message || "Failed to load provider profile. Please try again.";
      setError(message);
    } finally {
      if (seqRef.current === seq) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void fetchProfile();
    return () => {
      abortRef.current?.abort();
    };
  }, [fetchProfile]);

  const providerType = profile?.identity?.providerType;
  const providerTypeLabel = formatProviderTypeLabel(providerType);
  const overviewImageUrl =
    !avatarLoadError
      ? profile?.documents?.profileImage?.url || profile?.documents?.logo?.url
      : undefined;

  const matchingVolunteerGroup =
    providerType === "VOLUNTEER_GROUP" || !providerType
      ? profile?.volunteerGroupProfile
      : undefined;
  const matchingOrganization =
    providerType === "NGO" || !providerType
      ? profile?.organizationProfile
      : undefined;

  return (
    <ProviderLayout>
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold text-slate-900">
            Service Provider Profile
          </h1>
          <p className="text-sm text-slate-500">
            Review your registered provider identity, capabilities, verification documents, and approval status.
          </p>
        </div>

        {loading ? (
          <LoadingState message="Loading provider profile..." />
        ) : error || !profile ? (
          <div className="rounded-lg border border-slate-200 bg-white shadow-xs">
            <ErrorState message={error ?? "Provider profile unavailable."} />
            <div className="px-6 pb-6">
              <button
                type="button"
                onClick={() => void fetchProfile()}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 cursor-pointer"
              >
                <RefreshCw className="size-4" aria-hidden="true" />
                <span>Retry</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {/* A. Provider Overview */}
            <section
              aria-label="Provider Overview"
              className="rounded-lg border border-slate-200 bg-white p-5 sm:p-6 shadow-xs"
            >
              <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-center gap-4">
                  <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-full border border-slate-200 bg-blue-50 text-blue-700">
                    {overviewImageUrl ? (
                      <img
                        src={overviewImageUrl}
                        alt={profile.identity?.providerName || "Provider profile image"}
                        onError={() => setAvatarLoadError(true)}
                        className="size-full object-cover"
                      />
                    ) : providerType === "NGO" ? (
                      <Building2 className="size-7" aria-hidden="true" />
                    ) : providerType === "VOLUNTEER_GROUP" ? (
                      <Users className="size-7" aria-hidden="true" />
                    ) : (
                      <User className="size-7" aria-hidden="true" />
                    )}
                  </div>

                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="truncate text-lg font-semibold text-slate-900">
                        {profile.identity?.providerName || "Service Provider"}
                      </h2>
                      {providerTypeLabel && (
                        <StatusBadge variant="blue" label={providerTypeLabel} />
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                      {profile.status?.submittedAt && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="size-3.5 text-slate-400" aria-hidden="true" />
                          <span>
                            Submitted {formatDate(profile.status.submittedAt) || "—"}
                          </span>
                        </span>
                      )}
                      {profile.status?.reviewedAt && (
                        <span className="inline-flex items-center gap-1">
                          <CheckCircle2 className="size-3.5 text-slate-400" aria-hidden="true" />
                          <span>
                            Reviewed {formatDate(profile.status.reviewedAt) || "—"}
                          </span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {profile.status?.applicationStatus && (
                    <StatusBadge status={profile.status.applicationStatus} />
                  )}
                  {profile.status?.providerStatus && (
                    <StatusBadge status={profile.status.providerStatus} />
                  )}
                </div>
              </div>
            </section>

            {/* B. Provider Information */}
            <ProviderIdentitySection
              title="Provider Information"
              icon={<User className="size-5" aria-hidden="true" />}
              data={{
                providerType: providerTypeLabel,
                providerName: profile.identity?.providerName,
                responsiblePersonName: profile.identity?.responsiblePersonName,
                address: profile.identity?.address,
                phone: profile.identity?.phone,
              }}
            />

            {/* C. Organization Details */}
            {(matchingVolunteerGroup || matchingOrganization) && (
              <ProviderOrganizationSection
                icon={
                  matchingVolunteerGroup ? (
                    <Users className="size-5" aria-hidden="true" />
                  ) : (
                    <Building2 className="size-5" aria-hidden="true" />
                  )
                }
                data={{
                  providerType,
                  volunteerGroupProfile: matchingVolunteerGroup,
                  organizationProfile: matchingOrganization,
                }}
              />
            )}

            {/* D. Work Preferences */}
            <ProviderWorkPreferencesSection
              title="Work Preferences"
              icon={<Briefcase className="size-5" aria-hidden="true" />}
              data={{
                categoriesWillingToWork: profile.workPreferences?.categoriesWillingToWork,
                websiteLinks: profile.workPreferences?.websiteLinks,
              }}
            />

            {/* E. Documents & Verification */}
            <ProviderDocumentsSection
              title="Documents & Verification"
              icon={<FileText className="size-5" aria-hidden="true" />}
              providerType={providerType}
              documents={profile.documents ?? {}}
            />

            {/* F. Application & Operational Status */}
            <ProviderStatusSection
              title="Application & Operational Status"
              icon={<ClipboardCheck className="size-5" aria-hidden="true" />}
              status={{
                applicationStatus: profile.status?.applicationStatus,
                providerStatus: profile.status?.providerStatus,
                submittedAt: profile.status?.submittedAt,
                reviewedAt: profile.status?.reviewedAt,
                rejectionReason: profile.status?.rejectionReason,
              }}
            />

            {/* G. Payout Setup Indicator */}
            <DetailSection
              title="Payout Setup"
              icon={<Landmark className="size-5" aria-hidden="true" />}
            >
              <DetailField label="Payout Configuration">
                {hasPayoutDetails === true ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge variant="emerald" label="Payout details configured" />
                  </div>
                ) : hasPayoutDetails === false ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge variant="amber" label="Payout details not configured" />
                  </div>
                ) : (
                  <StatusBadge variant="neutral" label="Payout setup status unavailable" />
                )}
              </DetailField>
            </DetailSection>
          </div>
        )}
      </div>
    </ProviderLayout>
  );
}

export default ProviderProfilePage;
