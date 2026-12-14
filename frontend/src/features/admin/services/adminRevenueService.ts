import axiosInstance from "../../../api/axios";
import { ApiEndpoints } from "../../../shared/constants/apiEndpoints";
import type { PaginationMeta } from "../../../shared/types/Pagination";
import type {
  AdminPlatformRevenueOverview,
  AdminProviderFinanceDetail,
  AdminProviderFinanceOverviewItem,
  AdminRevenueIssueDetail,
  AdminRevenueIssueItem,
  RevenueRangePreset,
} from "../types/adminRevenueTypes";

export const adminRevenueService = {
  async getOverview(
    params?: {
      rangePreset?: RevenueRangePreset;
      startDate?: string;
      endDate?: string;
      fundingType?: string;
    },
    signal?: AbortSignal
  ): Promise<AdminPlatformRevenueOverview> {
    const query: Record<string, string> = {};
    if (params?.rangePreset) query.rangePreset = params.rangePreset;
    if (params?.startDate) query.startDate = params.startDate;
    if (params?.endDate) query.endDate = params.endDate;
    if (params?.fundingType && params.fundingType !== "ALL") {
      query.fundingType = params.fundingType;
    }

    const res = await axiosInstance.get(ApiEndpoints.ADMIN.REVENUE_OVERVIEW, {
      params: query,
      signal,
    });
    return res.data.data as AdminPlatformRevenueOverview;
  },

  async getIssues(
    params: {
      page: number;
      pageSize: number;
      search?: string;
      rangePreset?: RevenueRangePreset;
      startDate?: string;
      endDate?: string;
      fundingType?: string;
      issueStatus?: string;
      recognitionStatus?: string;
      reversalStatus?: string;
    },
    signal?: AbortSignal
  ): Promise<{ items: AdminRevenueIssueItem[]; pagination: PaginationMeta }> {
    const query: Record<string, string | number> = {
      page: params.page,
      pageSize: params.pageSize,
    };
    if (params.search?.trim()) query.search = params.search.trim();
    if (params.rangePreset) query.rangePreset = params.rangePreset;
    if (params.startDate) query.startDate = params.startDate;
    if (params.endDate) query.endDate = params.endDate;
    if (params.fundingType && params.fundingType !== "ALL") {
      query.fundingType = params.fundingType;
    }
    if (params.issueStatus && params.issueStatus !== "ALL") {
      query.issueStatus = params.issueStatus;
    }
    if (params.recognitionStatus && params.recognitionStatus !== "ALL") {
      query.recognitionStatus = params.recognitionStatus;
    }
    if (params.reversalStatus && params.reversalStatus !== "ALL") {
      query.reversalStatus = params.reversalStatus;
    }

    const res = await axiosInstance.get(ApiEndpoints.ADMIN.REVENUE_ISSUES, {
      params: query,
      signal,
    });
    return {
      items: (res.data.data ?? res.data.issues ?? []) as AdminRevenueIssueItem[],
      pagination: res.data.pagination as PaginationMeta,
    };
  },

  async getIssueDetail(
    issueId: string,
    signal?: AbortSignal
  ): Promise<AdminRevenueIssueDetail> {
    const res = await axiosInstance.get(
      ApiEndpoints.ADMIN.REVENUE_ISSUE_DETAIL(issueId),
      { signal }
    );
    return res.data.data as AdminRevenueIssueDetail;
  },

  async getProviders(
    params: {
      page: number;
      pageSize: number;
      search?: string;
    },
    signal?: AbortSignal
  ): Promise<{ items: AdminProviderFinanceOverviewItem[]; pagination: PaginationMeta }> {
    const query: Record<string, string | number> = {
      page: params.page,
      pageSize: params.pageSize,
    };
    if (params.search?.trim()) query.search = params.search.trim();

    const res = await axiosInstance.get(ApiEndpoints.ADMIN.REVENUE_PROVIDERS, {
      params: query,
      signal,
    });
    return {
      items: (res.data.data ?? res.data.providers ?? []) as AdminProviderFinanceOverviewItem[],
      pagination: res.data.pagination as PaginationMeta,
    };
  },

  async getProviderDetail(
    providerUserId: string,
    signal?: AbortSignal
  ): Promise<AdminProviderFinanceDetail> {
    const res = await axiosInstance.get(
      ApiEndpoints.ADMIN.REVENUE_PROVIDER_DETAIL(providerUserId),
      { signal }
    );
    return res.data.data as AdminProviderFinanceDetail;
  },
};
