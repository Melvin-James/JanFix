import type { AuthUser } from "../../auth/types/authUser";
import { DetailField } from "../../../components/UI/DetailField";
import { DetailGrid } from "../../../components/UI/DetailGrid";
import { StatusBadge } from "../../../components/UI/StatusBadge";
import { formatAdminRoleLabel } from "../utils/accountDisplay";

interface AdminAccountReadOnlyFieldsProps {
  user: AuthUser | null;
  showFullName?: boolean;
  showEmail?: boolean;
}

export function AdminAccountReadOnlyFields({
  user,
  showFullName = false,
  showEmail = true,
}: AdminAccountReadOnlyFieldsProps) {
  const roles = user?.roles ?? [];

  return (
    <DetailGrid columns={2}>
      {showFullName && (
        <DetailField label="Full Name" emptyText="Not specified">
          {user?.fullName?.trim() ? (
            <span className="font-medium text-slate-900">{user.fullName}</span>
          ) : (
            <span className="text-slate-400">Not specified</span>
          )}
        </DetailField>
      )}

      {showEmail && (
        <DetailField label="Email Address" emptyText="Not specified">
          {user?.email ? (
            <span className="break-all font-medium text-slate-900">{user.email}</span>
          ) : (
            <span className="text-slate-400">Not specified</span>
          )}
        </DetailField>
      )}

      <DetailField label="Role">
        {roles.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {roles.map((role) => (
              <StatusBadge
                key={role}
                variant={role === "ADMIN" ? "blue" : "slate"}
                label={formatAdminRoleLabel(role)}
              />
            ))}
          </div>
        ) : (
          <span className="text-slate-400">Not assigned</span>
        )}
      </DetailField>

      <DetailField label="Account Status">
        {user?.accountStatus ? (
          <StatusBadge status={user.accountStatus} />
        ) : (
          <span className="text-slate-400">Not available</span>
        )}
      </DetailField>

      <DetailField label="Email Verification">
        {typeof user?.isVerified === "boolean" ? (
          <StatusBadge
            variant={user.isVerified ? "emerald" : "amber"}
            label={user.isVerified ? "Verified" : "Not Verified"}
          />
        ) : (
          <span className="text-slate-400">Not available</span>
        )}
      </DetailField>
    </DetailGrid>
  );
}
