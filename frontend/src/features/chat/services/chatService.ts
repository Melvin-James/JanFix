import axiosInstance from "../../../api/axios";
import type {
  ChatCursor,
  GetChatMessagesResponse,
  GetChatRoomResponse,
} from "../types/chat";

export const getCommunityChatRoom = async (
  issueId: string
): Promise<GetChatRoomResponse> => {
  const response = await axiosInstance.get<GetChatRoomResponse>(
    `/community-activities/${issueId}/chat`
  );
  return response.data;
};

export const getCommunityChatMessages = async (
  issueId: string,
  cursor?: ChatCursor | null,
  limit = 30
): Promise<GetChatMessagesResponse> => {
  const response = await axiosInstance.get<GetChatMessagesResponse>(
    `/community-activities/${issueId}/messages`,
    {
      params: {
        limit,
        ...(cursor?.beforeCreatedAt && { beforeCreatedAt: cursor.beforeCreatedAt }),
        ...(cursor?.beforeId && { beforeId: cursor.beforeId }),
      },
    }
  );
  return response.data;
};
