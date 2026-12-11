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
    const queryParams: Record<string, string | number> = {
      page: params.page,
      pageSize: params.pageSize,
    };
    if (params.search?.trim()) {
      queryParams.search = params.search.trim();
    }

    const res = await axiosInstance.get(ApiEndpoints.ADMIN.FUND_RELEASES, {
      params: queryParams,
      signal,
    });
    return {
      issues: (res.data.issues ?? res.data.data ?? []) as AdminFundReleaseItem[],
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
    const res = await axiosInstance.post(`/admin/issues/${issueId}/operational-support/release`);
    return res.data.data;
  },

  async reviewCompletion(
    issueId: string,
    decision: "APPROVE" | "REJECT",
    rejectionReason?: string
  ) {
    const res = await axiosInstance.post(`/admin/issues/${issueId}/completion/review`, {
      decision,
      rejectionReason,
    });
    return res.data.data;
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
