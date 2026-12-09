import axiosInstance from "../../../api/axios";
import type {
  ProviderNocListParams,
  ProviderNocListResponse,
  SubmitNocPayload,
} from "../types/nocTypes";

export const providerNocService = {
  async getNocIssues(
    params: ProviderNocListParams,
    signal?: AbortSignal
  ): Promise<ProviderNocListResponse> {
    const queryParams: Record<string, string | number | boolean> = {
      page: params.page,
      limit: params.limit,
    };

    if (params.search && params.search.trim()) {
      queryParams.search = params.search.trim();
    }
    if (params.visibility) {
      queryParams.visibility = params.visibility;
    }
    if (params.nocStatus) {
      queryParams.nocStatus = params.nocStatus;
    }
    if (params.isCommunityIssue !== undefined) {
      queryParams.isCommunityIssue = params.isCommunityIssue;
    }

    const res = await axiosInstance.get("/provider/noc-issues", {
      params: queryParams,
      signal,
    });

    return res.data.data as ProviderNocListResponse;
  },

  async submitNoc(issueId: string, payload: SubmitNocPayload) {
    const res = await axiosInstance.post(
      `/provider/issues/${issueId}/permission`,
      payload
    );
    return res.data.data;
  },
};
