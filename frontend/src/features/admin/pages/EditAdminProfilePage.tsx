import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, CheckCircle2, Loader2, User } from "lucide-react";
import { useAuthStore } from "../../../store/authStore";
import { updateProfile } from "../../profile/services/profileService";
import { editProfileSchema } from "../../profile/validations/editProfileSchema";
import { AdminCard, AdminPageHeader } from "../components";
import { DetailSection } from "../../../components/UI/DetailSection";
import { AdminAccountReadOnlyFields } from "../components/AdminAccountReadOnlyFields";
import { getAdminInitials } from "../utils/accountDisplay";
import type { UserRole } from "../../../types/user";
import type { AccountStatus } from "../types/AccountStatus";

export function EditAdminProfilePage() {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const setUser = useAuthStore((state) => state.setUser);

  const [fullName, setFullName] = useState(user?.fullName ?? "");
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    setFullName(user?.fullName ?? "");
  }, [user?.fullName]);

  const initials = getAdminInitials(user?.fullName);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSuccessMessage(null);

    if (!user) {
      setError("Administrator session is unavailable. Please sign in again.");
      return;
    }

    const validation = editProfileSchema.safeParse({ fullName });
    if (!validation.success) {
      setError(validation.error.issues[0]?.message ?? "Please enter a valid full name.");
      return;
    }

    const trimmedName = validation.data.fullName;
    if (trimmedName === user.fullName.trim()) {
      setSuccessMessage("No changes made to your full name.");
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await updateProfile({ fullName: trimmedName });

      if (!response.success || !response.data?.user) {
        setError(response.message || "Unable to confirm profile update. Please try again.");
        return;
      }

      const updated = response.data.user;
      setUser({
        ...user,
        fullName: updated.fullName,
        roles: (updated.roles as UserRole[]) ?? user.roles,
        isVerified: updated.isVerified ?? user.isVerified,
        accountStatus: (updated.accountStatus as AccountStatus | undefined) ?? user.accountStatus,
      });
      setFullName(updated.fullName);
      setSuccessMessage("Your administrator display name has been updated.");
    } catch (err: unknown) {
      const serverMessage =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        "Failed to update profile. Please check your connection and try again.";
      setError(serverMessage);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 space-y-6">
      <div className="space-y-2">
        <Link
          to="/admin/profile"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 transition-colors hover:text-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500 rounded"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          <span>Back to Admin Profile</span>
        </Link>

        <AdminPageHeader
          title="Edit Admin Profile"
          description="Update your administrator display name. Account email, role, and status are managed by platform administration."
          className="mb-0"
        />
      </div>

      {successMessage && (
        <div
          role="status"
          className="flex flex-col gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="size-5 shrink-0 text-emerald-600" aria-hidden="true" />
            <span>{successMessage}</span>
          </div>
          <Link
            to="/admin/profile"
            className="text-xs font-semibold text-emerald-800 underline underline-offset-2 hover:text-emerald-900"
          >
            View Profile
          </Link>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          <span className="font-semibold">Error: </span>
          <span>{error}</span>
        </div>
      )}

      <AdminCard>
        <form onSubmit={handleSubmit} className="space-y-6 p-5 sm:p-6" noValidate>
          <div className="flex items-center gap-4 border-b border-slate-100 pb-5">
            <div
              className="flex size-14 shrink-0 items-center justify-center rounded-full bg-blue-50 text-base font-semibold text-blue-700 ring-1 ring-blue-200/70"
              aria-hidden="true"
            >
              {initials ? <span>{initials}</span> : <User className="size-6" />}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900">
                {user?.fullName?.trim() || "Administrator"}
              </p>
              <p className="text-xs text-slate-500">
                Only your display name can be edited on this page.
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="fullName" className="block text-sm font-medium text-slate-700">
              Full Name <span className="text-red-500">*</span>
            </label>
            <input
              id="fullName"
              name="fullName"
              type="text"
              required
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              disabled={isSubmitting || !user}
              placeholder="Enter your full name"
              aria-describedby="fullName-helper"
              className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500"
            />
            <p id="fullName-helper" className="text-xs text-slate-500">
              Only letters and spaces are allowed (3 to 50 characters).
            </p>
          </div>

          <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => navigate("/admin/profile")}
              disabled={isSubmitting}
              className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-slate-400 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={isSubmitting || !user}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  <span>Saving Changes...</span>
                </>
              ) : (
                <span>Save Changes</span>
              )}
            </button>
          </div>
        </form>
      </AdminCard>

      <DetailSection
        title="Read-Only Account Information"
        subtitle="These account attributes are verified or administratively controlled and cannot be modified here."
      >
        <AdminAccountReadOnlyFields user={user} showEmail />
      </DetailSection>
    </div>
  );
}

export default EditAdminProfilePage;
