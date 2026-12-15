import { Link } from "react-router-dom";
import { Edit3, Mail, ShieldCheck, User } from "lucide-react";
import { useAuthStore } from "../../../store/authStore";
import { AdminCard, AdminPageHeader } from "../components";
import { DetailSection } from "../../../components/UI/DetailSection";
import { StatusBadge } from "../../../components/UI/StatusBadge";
import { AdminAccountReadOnlyFields } from "../components/AdminAccountReadOnlyFields";
import { formatAdminRoleLabel, getAdminInitials } from "../utils/accountDisplay";

export function AdminProfilePage() {
  const user = useAuthStore((state) => state.user);
  const initials = getAdminInitials(user?.fullName);
  const roles = user?.roles ?? [];
  const hasAdminRole = roles.includes("ADMIN");
  const primaryRoleLabel = hasAdminRole
    ? formatAdminRoleLabel("ADMIN")
    : roles[0]
      ? formatAdminRoleLabel(roles[0])
      : null;

  return (
    <div className="p-4 sm:p-6 space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <AdminPageHeader
          title="Admin Profile"
          description="View your administrator account details and verification status."
          className="mb-0"
        />

        <Link
          to="/admin/profile/edit"
          className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 sm:w-auto"
        >
          <Edit3 className="size-4" aria-hidden="true" />
          <span>Edit Profile</span>
        </Link>
      </div>

      <AdminCard>
        <div className="p-5 sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-4">
              <div
                className="flex size-16 shrink-0 items-center justify-center rounded-full bg-blue-50 text-lg font-semibold text-blue-700 ring-1 ring-blue-200/70"
                aria-hidden="true"
              >
                {initials ? <span>{initials}</span> : <User className="size-7" />}
              </div>

              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="truncate text-lg font-semibold text-slate-900">
                    {user?.fullName?.trim() || "Administrator"}
                  </h2>
                  {primaryRoleLabel && (
                    <StatusBadge
                      variant="blue"
                      label={
                        <span className="inline-flex items-center gap-1">
                          <ShieldCheck className="size-3.5" aria-hidden="true" />
                          <span>{primaryRoleLabel}</span>
                        </span>
                      }
                    />
                  )}
                </div>

                {user?.email ? (
                  <p className="flex min-w-0 items-center gap-1.5 text-sm text-slate-600">
                    <Mail className="size-4 shrink-0 text-slate-400" aria-hidden="true" />
                    <span className="break-all">{user.email}</span>
                  </p>
                ) : (
                  <p className="text-sm text-slate-400">Email address unavailable</p>
                )}
              </div>
            </div>
          </div>
        </div>
      </AdminCard>

      <DetailSection
        title="Account Information"
        subtitle="Identity, role permissions, and verification status associated with your account."
      >
        <AdminAccountReadOnlyFields user={user} showFullName showEmail />
      </DetailSection>
    </div>
  );
}

export default AdminProfilePage;
