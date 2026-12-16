import type {
  IssueStatus,
  PublicMapIssue,
  PublicMapStatusGroup,
  PublicMapSummary,
} from "../types/issue";

export interface IssueStatusPresentation {
  status: IssueStatus;
  label: string;
  shortLabel: string;
  publicGroup: PublicMapStatusGroup | "EXCLUDED";
  isPublicMapVisible: boolean;
  solidClasses: string;
  softClasses: string;
  dotClasses: string;
  selectedRingClasses: string;
}

export const PUBLIC_MAP_ALLOWED_STATUSES: readonly IssueStatus[] = [
  "REPORTED",
  "VERIFIED",
  "PERMISSION_PENDING",
  "FUNDRAISING",
  "GOAL_REACHED",
  "PLANNED",
  "ONGOING",
  "COMPLETED",
  "RESOLVED",
] as const;

export const PUBLIC_STATUS_GROUP_DEFINITIONS: Record<
  PublicMapStatusGroup,
  {
    key: PublicMapStatusGroup;
    label: string;
    description: string;
    statuses: readonly IssueStatus[];
    representativeStatus: IssueStatus;
  }
> = {
  REPORTED: {
    key: "REPORTED",
    label: "Reported",
    description: "Newly submitted citizen reports",
    statuses: ["REPORTED"],
    representativeStatus: "REPORTED",
  },
  VERIFIED: {
    key: "VERIFIED",
    label: "Verified",
    description: "Reviewed and open for civic proposals",
    statuses: ["VERIFIED"],
    representativeStatus: "VERIFIED",
  },
  IN_PROGRESS: {
    key: "IN_PROGRESS",
    label: "In Progress",
    description: "Permission review, fundraising, planning, or active work",
    statuses: [
      "PERMISSION_PENDING",
      "FUNDRAISING",
      "GOAL_REACHED",
      "PLANNED",
      "ONGOING",
    ],
    representativeStatus: "ONGOING",
  },
  RESOLVED: {
    key: "RESOLVED",
    label: "Resolved",
    description: "Completed and verified civic improvements",
    statuses: ["COMPLETED", "RESOLVED"],
    representativeStatus: "RESOLVED",
  },
};

export const ISSUE_STATUS_PRESENTATION_MAP: Record<
  IssueStatus,
  IssueStatusPresentation
> = {
  REPORTED: {
    status: "REPORTED",
    label: "Reported",
    shortLabel: "Reported",
    publicGroup: "REPORTED",
    isPublicMapVisible: true,
    solidClasses: "bg-blue-600 text-white border-blue-700",
    softClasses: "bg-blue-50 text-blue-800 border-blue-200",
    dotClasses: "bg-blue-500",
    selectedRingClasses: "ring-2 ring-blue-300 ring-offset-1",
  },
  VERIFIED: {
    status: "VERIFIED",
    label: "Verified",
    shortLabel: "Verified",
    publicGroup: "VERIFIED",
    isPublicMapVisible: true,
    solidClasses: "bg-purple-600 text-white border-purple-700",
    softClasses: "bg-purple-50 text-purple-800 border-purple-200",
    dotClasses: "bg-purple-500",
    selectedRingClasses: "ring-2 ring-purple-300 ring-offset-1",
  },
  REJECTED: {
    status: "REJECTED",
    label: "Rejected",
    shortLabel: "Rejected",
    publicGroup: "EXCLUDED",
    isPublicMapVisible: false,
    solidClasses: "bg-red-700 text-white border-red-800",
    softClasses: "bg-red-50 text-red-800 border-red-200",
    dotClasses: "bg-red-600",
    selectedRingClasses: "ring-2 ring-red-300 ring-offset-1",
  },
  PERMISSION_PENDING: {
    status: "PERMISSION_PENDING",
    label: "Permission Pending",
    shortLabel: "Permission",
    publicGroup: "IN_PROGRESS",
    isPublicMapVisible: true,
    solidClasses: "bg-amber-400 text-amber-950 border-amber-500",
    softClasses: "bg-amber-50 text-amber-900 border-amber-300",
    dotClasses: "bg-amber-500",
    selectedRingClasses: "ring-2 ring-amber-300 ring-offset-1",
  },
  FUNDRAISING: {
    status: "FUNDRAISING",
    label: "Fundraising",
    shortLabel: "Fundraising",
    publicGroup: "IN_PROGRESS",
    isPublicMapVisible: true,
    solidClasses: "bg-orange-700 text-white border-orange-800",
    softClasses: "bg-orange-50 text-orange-800 border-orange-200",
    dotClasses: "bg-orange-600",
    selectedRingClasses: "ring-2 ring-orange-300 ring-offset-1",
  },
  GOAL_REACHED: {
    status: "GOAL_REACHED",
    label: "Goal Reached",
    shortLabel: "Goal Reached",
    publicGroup: "IN_PROGRESS",
    isPublicMapVisible: true,
    solidClasses: "bg-teal-700 text-white border-teal-800",
    softClasses: "bg-teal-50 text-teal-800 border-teal-200",
    dotClasses: "bg-teal-600",
    selectedRingClasses: "ring-2 ring-teal-300 ring-offset-1",
  },
  PLANNED: {
    status: "PLANNED",
    label: "Planned",
    shortLabel: "Planned",
    publicGroup: "IN_PROGRESS",
    isPublicMapVisible: true,
    solidClasses: "bg-indigo-600 text-white border-indigo-700",
    softClasses: "bg-indigo-50 text-indigo-800 border-indigo-200",
    dotClasses: "bg-indigo-600",
    selectedRingClasses: "ring-2 ring-indigo-300 ring-offset-1",
  },
  ONGOING: {
    status: "ONGOING",
    label: "Ongoing",
    shortLabel: "Ongoing",
    publicGroup: "IN_PROGRESS",
    isPublicMapVisible: true,
    solidClasses: "bg-green-700 text-white border-green-800",
    softClasses: "bg-green-50 text-green-800 border-green-200",
    dotClasses: "bg-green-600",
    selectedRingClasses: "ring-2 ring-green-300 ring-offset-1",
  },
  COMPLETED: {
    status: "COMPLETED",
    label: "Completed",
    shortLabel: "Completed",
    publicGroup: "RESOLVED",
    isPublicMapVisible: true,
    solidClasses: "bg-emerald-700 text-white border-emerald-800",
    softClasses: "bg-emerald-50 text-emerald-800 border-emerald-200",
    dotClasses: "bg-emerald-600",
    selectedRingClasses: "ring-2 ring-emerald-300 ring-offset-1",
  },
  RESOLVED: {
    status: "RESOLVED",
    label: "Resolved",
    shortLabel: "Resolved",
    publicGroup: "RESOLVED",
    isPublicMapVisible: true,
    solidClasses: "bg-green-900 text-white border-green-950",
    softClasses: "bg-green-100 text-green-950 border-green-400",
    dotClasses: "bg-green-900",
    selectedRingClasses: "ring-2 ring-green-400 ring-offset-1",
  },
};

export function getIssueStatusPresentation(
  status: IssueStatus
): IssueStatusPresentation {
  return ISSUE_STATUS_PRESENTATION_MAP[status] ?? ISSUE_STATUS_PRESENTATION_MAP.REPORTED;
}

export function isPublicMapStatus(status: IssueStatus): boolean {
  return getIssueStatusPresentation(status).isPublicMapVisible;
}

export function getPublicStatusGroup(
  status: IssueStatus
): PublicMapStatusGroup | "EXCLUDED" {
  return getIssueStatusPresentation(status).publicGroup;
}

export function filterPublicMapIssues(
  issues: PublicMapIssue[],
  filters: {
    statusGroup?: PublicMapStatusGroup | "ALL";
    categoryId?: string;
    search?: string;
  }
): PublicMapIssue[] {
  const query = filters.search?.trim().toLowerCase() ?? "";

  return issues.filter((issue) => {
    if (!isPublicMapStatus(issue.status)) {
      return false;
    }

    if (filters.statusGroup && filters.statusGroup !== "ALL") {
      if (getPublicStatusGroup(issue.status) !== filters.statusGroup) {
        return false;
      }
    }

    if (filters.categoryId && filters.categoryId !== "ALL") {
      if (issue.categoryId !== filters.categoryId) {
        return false;
      }
    }

    if (query) {
      const haystacks = [
        issue.title,
        issue.categoryName,
        issue.location?.locality ?? "",
        issue.location?.city ?? "",
      ];
      const matches = haystacks.some((val) => val.toLowerCase().includes(query));
      if (!matches) {
        return false;
      }
    }

    return true;
  });
}

export function computePublicMapSummary(issues: PublicMapIssue[]): PublicMapSummary {
  let reported = 0;
  let verified = 0;
  let inProgress = 0;
  let resolved = 0;

  for (const issue of issues) {
    const group = getPublicStatusGroup(issue.status);
    if (group === "REPORTED") reported += 1;
    else if (group === "VERIFIED") verified += 1;
    else if (group === "IN_PROGRESS") inProgress += 1;
    else if (group === "RESOLVED") resolved += 1;
  }

  return {
    total: reported + verified + inProgress + resolved,
    reported,
    verified,
    inProgress,
    resolved,
  };
}
