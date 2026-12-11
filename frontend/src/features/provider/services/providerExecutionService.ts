import axiosInstance from "../../../api/axios";
import { ApiEndpoints } from "../../../shared/constants/apiEndpoints";
import type { PaginationMeta } from "../../../shared/types/Pagination";
import type { Issue } from "../../issues/types/issue";

export interface ProviderWalletData {
  id: string;
  providerUserId: string;
  balancePaise: number;
  totalCreditedPaise: number;
}

export interface ProviderWalletTransactionItem {
  id: string;
  issueId: string;
  issueTitle?: string;
  proposalId: string;
  type: "OPERATIONAL_SUPPORT" | "COMPLETION_RELEASE";
  direction: "CREDIT";
  amountPaise: number;
  status: "COMPLETED";
  description: string;
  createdAt: string;
}

export interface AssignedWorkIssueItem {
  id: string;
  title: string;
  status: string;
  categoryName?: string;
  location?: { address?: string; city?: string };
  fundingSnapshot?: {
    providerBudgetPaise: number;
    operationalSupportPaise?: number;
    finalReleasePaise?: number;
    operationalSupportReleasedAt?: string;
  };
  executionDetails?: {
    expectedStartDate?: string;
    plannedAt?: string;
    completionStatus?: "PENDING" | "APPROVED" | "REJECTED";
  };
  createdAt: string;
}

export const providerExecutionService = {
  async getGoalReachedProjects(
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

    const res = await axiosInstance.get(ApiEndpoints.PROVIDER.GOAL_REACHED, {
      params: queryParams,
      signal,
    });
    return {
      issues: (res.data.issues ?? res.data.data ?? []) as Issue[],
      pagination: res.data.pagination as PaginationMeta,
    };
  },

  async getAssignedWork(page = 1, limit = 10) {
    const res = await axiosInstance.get("/provider/assigned-work", { params: { page, limit } });
    return res.data.data as {
      issues: AssignedWorkIssueItem[];
      total: number;
      page: number;
      limit: number;
      totalPages: number;
    };
  },

  async getWallet(page = 1, limit = 15) {
    const res = await axiosInstance.get("/provider/wallet", { params: { page, limit } });
    return res.data.data as {
      wallet: ProviderWalletData;
      transactions: ProviderWalletTransactionItem[];
      total: number;
      page: number;
      limit: number;
      totalPages: number;
    };
  },

  async submitPermission(
    issueId: string,
    payload: {
      authorityName: string;
      referenceNumber?: string;
      issueDate?: string;
      document: { url: string; key: string; mimeType: string; size: number };
    }
  ) {
    const res = await axiosInstance.post(`/provider/issues/${issueId}/permission`, payload);
    return res.data.data;
  },

  async submitExpectedStartDate(issueId: string, expectedStartDate: string) {
    const res = await axiosInstance.post(
      ApiEndpoints.PROVIDER.EXPECTED_START_DATE(issueId),
      {
        expectedStartDate,
      }
    );
    return (res.data.issue ?? res.data.data) as Issue;
  },

  async submitCompletionProof(
    issueId: string,
    proofs: Array<{ url: string; key: string; mimeType: string; size: number }>
  ) {
    const res = await axiosInstance.post(`/provider/issues/${issueId}/completion-proof`, {
      proofs,
    });
    return res.data.data;
  },
};
