export type CommunityChatRoomStatus = "ACTIVE" | "ARCHIVED";

export type CommunityChatMessageType = "TEXT" | "SYSTEM";

export type SocketConnectionStatus =
  | "connecting"
  | "connected"
  | "reconnecting"
  | "disconnected"
  | "failed";

export interface CommunityChatRoom {
  roomId: string;
  issueId: string;
  issueTitle: string;
  roomStatus: CommunityChatRoomStatus;
  participantCount: number;
  requiresCommunityChat: boolean;
  currentUserId: string;
}

export interface CommunityChatMessage {
  id: string;
  roomId: string;
  issueId: string;
  senderId: string;
  senderName: string;
  message: string;
  messageType: CommunityChatMessageType;
  clientMessageId?: string;
  createdAt: string;
}

export interface ChatCursor {
  beforeCreatedAt: string;
  beforeId: string;
}

export interface GetChatRoomResponse {
  success: boolean;
  room: CommunityChatRoom;
}

export interface GetChatMessagesResponse {
  success: boolean;
  messages: CommunityChatMessage[];
  hasMore: boolean;
  nextCursor: ChatCursor | null;
}
