import axiosInstance from "../../../api/axios";
import { ApiEndpoints } from "../../../shared/constants/apiEndpoints";
import type { PaginationMeta } from "../../../shared/types/Pagination";
import type { UploadedFile } from "../../../types/uploadedFile";
import type { Issue, PublicProviderProfile } from "../../issues/types/issue";

export interface AdminFundReleaseProvider extends PublicProviderProfile {
  displayName: string;
}

export interface AdminFundReleaseItem extends Issue {
  selectedProvider?: AdminFundReleaseProvider;
}

export interface AdminProviderReleasesSummary {
  readyToReleaseCount: number;
  awaitingCompletionCount: number;
  pendingPostponementCount?: number;
  delayedWorkCount?: number;
  missingScheduleCount?: number;
  totalReleasedPaise: number;
  totalReleasedRupees: number;
  totalTransactionsCount: number;
  operationalSupportReleasedPaise: number;
  completionReleasePaise: number;
}

export interface OperationalSupportTransactionSummary {
  id: string;
  amountPaise: number;
  amountRupees: number;
  status: "COMPLETED";
  description: string;
  createdAt: string;
  releasedById: string;
  releasedByName: string;
}

export interface AdminAwaitingCompletionItem extends AdminFundReleaseItem {
  operationalSupportTransaction?: OperationalSupportTransactionSummary;
}

export interface AdminReleaseHistoryItem {
  id: string;
  type: "OPERATIONAL_SUPPORT" | "COMPLETION_RELEASE";
  direction: "CREDIT";
  status: "COMPLETED";
  amountPaise: number;
  amountRupees: number;
  description: string;
  createdAt: string;
  proposalId: string;
  provider: {
    id: string;
    displayName: string;
    providerType?: string;
  };
  issue: {
    id: string;
    title: string;
    status: string;
    categoryName?: string;
    locationSummary?: string;
  };
  releasedBy: {
    id: string;
    fullName: string;
  };
}

export interface OperationalSupportReleaseResult {
  issue: Issue;
  wallet: {
    id: string;
    providerUserId: string;
    balancePaise: number;
    totalCreditedPaise: number;
  };
  transaction: {
    id: string;
    providerUserId: string;
    issueId: string;
    proposalId: string;
    type: "OPERATIONAL_SUPPORT" | "COMPLETION_RELEASE";
    direction: "CREDIT";
    amountPaise: number;
    status: "COMPLETED";
    description: string;
    releasedBy: string;
    createdAt: string;
  };
}

export interface AdminNocItem {
  id: string;
  title: string;
  description: string;
  imageUrl?: string;
  categoryName?: string;
  visibility: "PUBLIC" | "PRIVATE";
  isCommunityIssue: boolean;
  status: string;
  fundingType?: "COMMUNITY_FUNDING" | "NGO_OWN_FUNDING";
  provider: {
    id?: string;
    fullName: string;
    providerType?: string;
    organizationName?: string;
  } | null;
  permissionReview: {
    authorityName: string;
    referenceNumber?: string;
    issueDate?: string;
    document: UploadedFile;
    submittedAt: string;
    status: "PENDING" | "APPROVED" | "REJECTED";
    reviewedAt?: string;
    rejectionReason?: string;
  } | null;
}

export interface AdminNocListParams {
  page: number;
  limit: number;
  search?: string;
  reviewStatus?: "PENDING" | "APPROVED" | "REJECTED" | "ALL";
  visibility?: "PUBLIC" | "PRIVATE";
  isCommunityIssue?: boolean;
}

export interface FundReleaseConfigItem {
  id: string;
  operationalSupportPercent: number;
  finalReleasePercent: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  status: "ACTIVE" | "SCHEDULED" | "EXPIRED";
  createdAt: string;
}

export interface FundReleaseConfigOverview {
  current: FundReleaseConfigItem | null;
  upcoming: FundReleaseConfigItem | null;
  latestEndDate: string | null;
  history: FundReleaseConfigItem[];
}

export const adminExecutionService = {
  async getFundReleases(
    params: { page: number; pageSize: number; search?: string },
    signal?: AbortSignal
  ) {
    return this.getReadyToRelease(params, signal);
  },

  async getProviderReleasesSummary(signal?: AbortSignal) {
    const res = await axiosInstance.get(
      ApiEndpoints.ADMIN.PROVIDER_RELEASES_SUMMARY,
      { signal }
    );
    return res.data.data as AdminProviderReleasesSummary;
  },

  async getReadyToRelease(
    params: { page: number; pageSize: number; search?: string },
    signal?: AbortSignal
  ) {
    const queryParams: Record<string, string | number> = {
      page: params.page,
      pageSize: params.pageSize,
    };
    if (params.search?.trim()) {
      queryParams.search = params.search.trim();
    }

    const res = await axiosInstance.get(
      ApiEndpoints.ADMIN.PROVIDER_RELEASES_READY,
      {
        params: queryParams,
        signal,
      }
    );
    return {
      issues: (res.data.issues ?? res.data.data ?? []) as AdminFundReleaseItem[],
      pagination: res.data.pagination as PaginationMeta,
    };
  },

  async getAwaitingCompletion(
    params: {
      page: number;
      pageSize: number;
      search?: string;
      completionStatus?: "ALL" | "PENDING" | "REJECTED" | "NOT_SUBMITTED";
      executionStatus?:
        | "ALL"
        | "UPCOMING"
        | "POSTPONEMENT_REQUESTED"
        | "POSTPONED"
        | "RESCHEDULED"
        | "ONGOING"
        | "DELAYED"
        | "MISSING_SCHEDULE";
    },
    signal?: AbortSignal
  ) {
    const queryParams: Record<string, string | number> = {
      page: params.page,
      pageSize: params.pageSize,
    };
    if (params.search?.trim()) {
      queryParams.search = params.search.trim();
    }
    if (params.completionStatus && params.completionStatus !== "ALL") {
      queryParams.completionStatus = params.completionStatus;
    }
    if (params.executionStatus && params.executionStatus !== "ALL") {
      queryParams.executionStatus = params.executionStatus;
    }

    const res = await axiosInstance.get(
      ApiEndpoints.ADMIN.PROVIDER_RELEASES_AWAITING,
      {
        params: queryParams,
        signal,
      }
    );
    return {
      issues: (res.data.issues ?? res.data.data ?? []) as AdminAwaitingCompletionItem[],
      pagination: res.data.pagination as PaginationMeta,
    };
  },

  async getReleaseHistory(
    params: {
      page: number;
      pageSize: number;
      search?: string;
      type?: "ALL" | "OPERATIONAL_SUPPORT" | "COMPLETION_RELEASE";
      status?: "ALL" | "COMPLETED";
      startDate?: string;
      endDate?: string;
    },
    signal?: AbortSignal
  ) {
    const queryParams: Record<string, string | number> = {
      page: params.page,
      pageSize: params.pageSize,
    };
    if (params.search?.trim()) queryParams.search = params.search.trim();
    if (params.type && params.type !== "ALL") queryParams.type = params.type;
    if (params.status && params.status !== "ALL") queryParams.status = params.status;
    if (params.startDate) queryParams.startDate = params.startDate;
    if (params.endDate) queryParams.endDate = params.endDate;

    const res = await axiosInstance.get(
      ApiEndpoints.ADMIN.PROVIDER_RELEASES_HISTORY,
      {
        params: queryParams,
        signal,
      }
    );
    return {
      transactions: (res.data.transactions ?? res.data.data ?? []) as AdminReleaseHistoryItem[],
      pagination: res.data.pagination as PaginationMeta,
    };
  },

  async getNocManagementList(
    params: AdminNocListParams,
    signal?: AbortSignal
  ) {
    const queryParams: Record<string, string | number | boolean> = {
      page: params.page,
      limit: params.limit,
    };
    if (params.search?.trim()) queryParams.search = params.search.trim();
    if (params.reviewStatus) queryParams.reviewStatus = params.reviewStatus;
    if (params.visibility) queryParams.visibility = params.visibility;
    if (params.isCommunityIssue !== undefined) {
      queryParams.isCommunityIssue = params.isCommunityIssue;
    }

    const res = await axiosInstance.get("/admin/noc-management", {
      params: queryParams,
      signal,
    });
    return res.data.data as {
      items: AdminNocItem[];
      totalItems: number;
      page: number;
      limit: number;
      totalPages: number;
    };
  },

  async getNocDocumentUrl(issueId: string) {
    const res = await axiosInstance.get(`/admin/noc-management/${issueId}/document-url`);
    return res.data.data as { url: string };
  },
  async reviewPermission(
    issueId: string,
    decision: "APPROVE" | "REJECT",
    rejectionReason?: string
  ) {
    const res = await axiosInstance.post(`/admin/issues/${issueId}/permission/review`, {
      decision,
      rejectionReason,
    });
    return res.data.data;
  },

  async releaseOperationalSupport(issueId: string) {
    const res = await axiosInstance.post(
      ApiEndpoints.ADMIN.RELEASE_OPERATIONAL_SUPPORT(issueId)
    );
    return res.data.data as OperationalSupportReleaseResult;
  },

  async reviewPostponement(
    issueId: string,
    decision: "APPROVE" | "REJECT",
    decisionMessage: string
  ) {
    const res = await axiosInstance.post(
      ApiEndpoints.ADMIN.REVIEW_POSTPONEMENT(issueId),
      {
        decision,
        decisionMessage,
      }
    );
    return res.data.data as Issue;
  },

  async reviewCompletion(
    issueId: string,
    decision: "APPROVE" | "REJECT",
    rejectionReason?: string
  ) {
    const res = await axiosInstance.post(
      ApiEndpoints.ADMIN.REVIEW_COMPLETION(issueId),
      {
        decision,
        rejectionReason,
      }
    );
    return res.data.data as Issue;
  },

  async getReleaseSettings() {
    const res = await axiosInstance.get("/admin/settings/release-split");
    return res.data.data as FundReleaseConfigOverview;
  },

  async createReleaseConfiguration(payload: {
    operationalSupportPercent: number;
    finalReleasePercent: number;
    effectiveFrom: string;
    effectiveTo: string;
  }) {
    const res = await axiosInstance.post("/admin/settings/release-split", payload);
    return res.data.data as FundReleaseConfigItem;
  },
};
