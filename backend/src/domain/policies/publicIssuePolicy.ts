import { IssueStatus } from "../enums/IssueStatus.ts";

export type PublicMapStatusGroup = "REPORTED" | "VERIFIED" | "IN_PROGRESS" | "RESOLVED";

export const PUBLIC_VISIBLE_ISSUE_STATUSES: readonly IssueStatus[] = [
    IssueStatus.REPORTED,
    IssueStatus.VERIFIED,
    IssueStatus.PERMISSION_PENDING,
    IssueStatus.FUNDRAISING,
    IssueStatus.GOAL_REACHED,
    IssueStatus.PLANNED,
    IssueStatus.ONGOING,
    IssueStatus.COMPLETED,
    IssueStatus.RESOLVED,
] as const;

export const PUBLIC_STATUS_GROUPS: Record<PublicMapStatusGroup, readonly IssueStatus[]> = {
    REPORTED: [IssueStatus.REPORTED],
    VERIFIED: [IssueStatus.VERIFIED],
    IN_PROGRESS: [
        IssueStatus.PERMISSION_PENDING,
        IssueStatus.FUNDRAISING,
        IssueStatus.GOAL_REACHED,
        IssueStatus.PLANNED,
        IssueStatus.ONGOING,
    ],
    RESOLVED: [IssueStatus.COMPLETED, IssueStatus.RESOLVED],
};

export function isPubliclyVisibleIssueStatus(status: unknown): status is IssueStatus {
    return (
        typeof status === "string" &&
        PUBLIC_VISIBLE_ISSUE_STATUSES.includes(status as IssueStatus)
    );
}

export function isValidPublicCoordinates(
    latitude?: number | null,
    longitude?: number | null
): boolean {
    if (
        typeof latitude !== "number" ||
        typeof longitude !== "number" ||
        !Number.isFinite(latitude) ||
        !Number.isFinite(longitude)
    ) {
        return false;
    }

    if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
        return false;
    }

    // Exclude uninitialized (0, 0) Null Island sentinel coordinates
    if (latitude === 0 && longitude === 0) {
        return false;
    }

    return true;
}
