import axiosInstance from "../../../api/axios";
import { ApiEndpoints } from "../../../shared/constants/apiEndpoints";
import type { PaginationMeta } from "../../../shared/types/Pagination";
import type { Issue, IssueExecutionDetails, PublicSelectedProposal } from "../../issues/types/issue";
import type { UploadedFile } from "../../../types/uploadedFile";
import type {
  ProviderProjectFinancialDetail,
  ProviderProjectFinancialItem,
  ProviderRevenueOverview,
} from "../types/providerRevenueTypes";

export interface ProviderWalletTransactionsFilter {
  type?: "ALL" | "OPERATIONAL_SUPPORT" | "COMPLETION_RELEASE";
  status?: "ALL" | "COMPLETED";
  startDate?: string;
  endDate?: string;
  search?: string;
}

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

export interface AssignedWorkIssueItem extends Issue {
  executionDetails?: IssueExecutionDetails;
  selectedProposal?: PublicSelectedProposal;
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

  async getAssignedWork(
    page = 1,
    limit = 10,
    filters?: { executionStatus?: string; search?: string }
  ) {
    const params: Record<string, string | number> = { page, limit };
    if (filters?.executionStatus && filters.executionStatus !== "ALL") {
      params.executionStatus = filters.executionStatus;
    }
    if (filters?.search?.trim()) {
      params.search = filters.search.trim();
    }
    const res = await axiosInstance.get("/provider/assigned-work", { params });
    return res.data.data as {
      issues: AssignedWorkIssueItem[];
      total: number;
      page: number;
      limit: number;
      totalPages: number;
    };
  },

  async getWallet(
    page = 1,
    limit = 15,
    filters?: ProviderWalletTransactionsFilter,
    signal?: AbortSignal
  ) {
    const params: Record<string, string | number> = { page, limit };
    if (filters?.type && filters.type !== "ALL") params.type = filters.type;
    if (filters?.status && filters.status !== "ALL") params.status = filters.status;
    if (filters?.startDate) params.startDate = filters.startDate;
    if (filters?.endDate) params.endDate = filters.endDate;
    if (filters?.search?.trim()) params.search = filters.search.trim();

    const res = await axiosInstance.get(ApiEndpoints.PROVIDER.WALLET, {
      params,
      signal,
    });
    return res.data.data as {
      wallet: ProviderWalletData;
      transactions: ProviderWalletTransactionItem[];
      total: number;
      page: number;
      limit: number;
      totalPages: number;
    };
  },

  async getRevenueOverview(signal?: AbortSignal): Promise<ProviderRevenueOverview> {
    const res = await axiosInstance.get(ApiEndpoints.PROVIDER.REVENUE_OVERVIEW, {
      signal,
    });
    return res.data.data as ProviderRevenueOverview;
  },

  async getRevenueProjects(
    params: {
      page: number;
      pageSize: number;
      search?: string;
      status?: string;
      fundingType?: string;
    },
    signal?: AbortSignal
  ): Promise<{ items: ProviderProjectFinancialItem[]; pagination: PaginationMeta }> {
    const queryParams: Record<string, string | number> = {
      page: params.page,
      pageSize: params.pageSize,
    };
    if (params.search?.trim()) queryParams.search = params.search.trim();
    if (params.status && params.status !== "ALL") queryParams.status = params.status;
    if (params.fundingType && params.fundingType !== "ALL") {
      queryParams.fundingType = params.fundingType;
    }

    const res = await axiosInstance.get(ApiEndpoints.PROVIDER.REVENUE_PROJECTS, {
      params: queryParams,
      signal,
    });
    return {
      items: (res.data.data ?? res.data.projects ?? []) as ProviderProjectFinancialItem[],
      pagination: res.data.pagination as PaginationMeta,
    };
  },

  async getRevenueProjectDetail(
    issueId: string,
    signal?: AbortSignal
  ): Promise<ProviderProjectFinancialDetail> {
    const res = await axiosInstance.get(
      ApiEndpoints.PROVIDER.REVENUE_PROJECT_DETAIL(issueId),
      { signal }
    );
    return res.data.data as ProviderProjectFinancialDetail;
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

  async requestPostponement(
    issueId: string,
    payload: {
      reason: string;
      proofDocument: UploadedFile;
      referencedScheduledStartAt?: string;
    }
  ) {
    const res = await axiosInstance.post(
      ApiEndpoints.PROVIDER.REQUEST_POSTPONEMENT(issueId),
      payload
    );
    return res.data.data as Issue;
  },

  async rescheduleWork(
    issueId: string,
    payload: {
      scheduledDate: string;
      executionRoadmap: {
        id?: string;
        heading: string;
        description: string;
        startTime: string;
        endTime: string;
        order: number;
      }[];
    }
  ) {
    const res = await axiosInstance.post(
      ApiEndpoints.PROVIDER.RESCHEDULE_WORK(issueId),
      payload
    );
    return res.data.data as Issue;
  },

  async startWork(issueId: string) {
    const res = await axiosInstance.post(ApiEndpoints.PROVIDER.START_WORK(issueId));
    return res.data.data as Issue;
  },

  async submitCompletionProof(
    issueId: string,
    payload: {
      proofs: UploadedFile[];
      description?: string;
    }
  ) {
    const res = await axiosInstance.post(`/provider/issues/${issueId}/completion-proof`, payload);
    return res.data.data as Issue;
  },
};
