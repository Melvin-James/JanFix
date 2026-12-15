export function formatAdminRoleLabel(role: string): string {
  switch (role) {
    case "ADMIN":
      return "Admin";
    case "SERVICE_PROVIDER":
      return "Service Provider";
    case "USER":
      return "Citizen";
    default:
      return role;
  }
}

export function getAdminInitials(fullName?: string | null): string | null {
  const trimmed = fullName?.trim();
  if (!trimmed) return null;

  const parts = trimmed.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return null;
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();

  return `${parts[0]![0] ?? ""}${parts[parts.length - 1]![0] ?? ""}`.toUpperCase();
}
