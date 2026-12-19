import axiosInstance from "../../../api/axios";
import type {
  CreateCommentPayload,
  CreateCommentResponse,
  CreateIssuePayload,
  CreateIssueResponse,
  FeedIssuesParams,
  FeedIssuesResponse,
  IssueCommentsResponse,
  IssueDetailsResponse,
  UpvoteStateResponse,
  UserIssuesResponse,
  RegisterCommunityActivityPayload,
  RegisterCommunityActivityResponse,
  CommunityActivityStatusResponse,
  PrivateIssueMemberItem,
  PrivateIssueAutocompleteUser,
  PublicMapIssuesParams,
  PublicMapIssuesResponse,
  PublicIssueStats,
  PublicIssueStatsResponse,
} from "../types/issue";
import type { Category } from "../../admin/types/Category";

export const getActiveIssueCategories = async (): Promise<Category[]> => {
  const response = await axiosInstance.get<{
    success: boolean;
    categories: Category[];
  }>("/issues/categories");
  return response.data.categories;
};

export const createIssue = async (
  payload: CreateIssuePayload
): Promise<CreateIssueResponse> => {
  const response = await axiosInstance.post<CreateIssueResponse>(
    "/issues",
    payload
  );
  return response.data;
};

export const getIssueById = async (
  issueId: string,
  signal?: AbortSignal
): Promise<IssueDetailsResponse> => {
  const response = await axiosInstance.get<IssueDetailsResponse>(
    `/issues/${issueId}`,
    signal ? { signal } : undefined
  );
  return response.data;
};

export const getMyIssues = async (
  page = 1,
  pageSize = 10
): Promise<UserIssuesResponse> => {
  const response = await axiosInstance.get<UserIssuesResponse>(
    "/issues/my-issues",
    {
      params: { page, pageSize },
    }
  );
  return response.data;
};

export const getFeedIssues = async (
  params?: FeedIssuesParams,
  signal?: AbortSignal
): Promise<FeedIssuesResponse> => {
  const response = await axiosInstance.get<FeedIssuesResponse>("/issues", {
    params,
    ...(signal ? { signal } : {}),
  });
  return response.data;
};

export const getCommunityActivities = async (
  params?: FeedIssuesParams,
  signal?: AbortSignal
): Promise<FeedIssuesResponse> => {
  const response = await axiosInstance.get<FeedIssuesResponse>(
    "/issues/community-activities",
    {
      params,
      ...(signal ? { signal } : {}),
    }
  );
  return response.data;
};

export const addIssueUpvote = async (issueId: string): Promise<UpvoteStateResponse> => {
  const response = await axiosInstance.post<UpvoteStateResponse>(`/issues/${issueId}/upvote`);
  return response.data;
};

export const removeIssueUpvote = async (issueId: string): Promise<UpvoteStateResponse> => {
  const response = await axiosInstance.delete<UpvoteStateResponse>(`/issues/${issueId}/upvote`);
  return response.data;
};

export const getIssueUpvoteStatus = async (
  issueId: string,
  signal?: AbortSignal
): Promise<UpvoteStateResponse> => {
  const response = await axiosInstance.get<UpvoteStateResponse>(
    `/issues/${issueId}/upvote`,
    signal ? { signal } : undefined
  );
  return response.data;
};

export const getIssueComments = async (
  issueId: string,
  page = 1,
  pageSize = 20
): Promise<IssueCommentsResponse> => {
  const response = await axiosInstance.get<IssueCommentsResponse>(`/issues/${issueId}/comments`, {
    params: { page, pageSize },
  });
  return response.data;
};

export const createIssueComment = async (
  issueId: string,
  payload: CreateCommentPayload
): Promise<CreateCommentResponse> => {
  const response = await axiosInstance.post<CreateCommentResponse>(
    `/issues/${issueId}/comments`,
    payload
  );
  return response.data;
};

export const registerCommunityActivity = async (
  issueId: string,
  payload: RegisterCommunityActivityPayload
): Promise<RegisterCommunityActivityResponse> => {
  const response = await axiosInstance.post<RegisterCommunityActivityResponse>(
    `/issues/${issueId}/community-activity/register`,
    payload
  );
  return response.data;
};

export const getCommunityActivityStatus = async (
  issueId: string
): Promise<CommunityActivityStatusResponse> => {
  const response = await axiosInstance.get<CommunityActivityStatusResponse>(
    `/issues/${issueId}/community-activity/status`
  );
  return response.data;
};

export const getPrivateIssueMembers = async (
  issueId: string
): Promise<PrivateIssueMemberItem[]> => {
  const response = await axiosInstance.get<{
    success: boolean;
    members: PrivateIssueMemberItem[];
  }>(`/private-issues/${issueId}/members`);
  return response.data.members;
};

export const searchPrivateIssueUsers = async (
  issueId: string,
  query: string
): Promise<PrivateIssueAutocompleteUser[]> => {
  const response = await axiosInstance.get<{
    success: boolean;
    users: PrivateIssueAutocompleteUser[];
  }>(`/private-issues/${issueId}/users/search`, {
    params: { q: query },
  });
  return response.data.users;
};

export const addPrivateIssueMembers = async (
  issueId: string,
  userIds: string[]
): Promise<{
  success: boolean;
  message: string;
  addedUserIds: string[];
  alreadyMemberUserIds: string[];
}> => {
  const response = await axiosInstance.post<{
    success: boolean;
    message: string;
    addedUserIds: string[];
    alreadyMemberUserIds: string[];
  }>(`/private-issues/${issueId}/members`, { userIds });
  return response.data;
};

export const getPublicMapIssues = async (
  params?: PublicMapIssuesParams,
  signal?: AbortSignal
): Promise<PublicMapIssuesResponse> => {
  const response = await axiosInstance.get<PublicMapIssuesResponse>(
    "/issues/public-map",
    {
      params,
      ...(signal ? { signal } : {}),
    }
  );
  return response.data;
};

export const getPublicIssueStats = async (
  signal?: AbortSignal
): Promise<PublicIssueStats> => {
  const response = await axiosInstance.get<PublicIssueStatsResponse>(
    "/issues/public-stats",
    signal ? { signal } : undefined
  );
  return response.data.stats;
};


