import axiosInstance from "../../../api/axios";
import type { UploadedFile } from "../../../types/uploadedFile";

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

export const adminExecutionService = {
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
    return res.data.data as {
      operationalSupportPercent: number;
      finalReleasePercent: number;
    };
  },

  async updateReleaseSettings(operationalSupportPercent: number, finalReleasePercent: number) {
    const res = await axiosInstance.patch("/admin/settings/release-split", {
      operationalSupportPercent,
      finalReleasePercent,
    });
    return res.data.data;
  },
};
