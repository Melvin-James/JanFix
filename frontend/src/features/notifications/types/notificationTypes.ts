export type NotificationType =
  | "PROPOSAL_SELECTED"
  | "PROPOSAL_NOT_SELECTED"
  | "REPORTER_PROPOSAL_SELECTED"
  | "PRIVATE_ISSUE_MEMBER_ADDED"
  | "PERMISSION_SUBMITTED"
  | "PERMISSION_APPROVED"
  | "PERMISSION_REJECTED"
  | "GOAL_REACHED"
  | "OPERATIONAL_SUPPORT_RELEASED"
  | "EXPECTED_START_DATE_SUBMITTED"
  | "COMPLETION_PROOF_SUBMITTED"
  | "COMPLETION_PROOF_REJECTED"
  | "WORK_POSTPONEMENT_REQUESTED"
  | "WORK_POSTPONEMENT_APPROVED"
  | "WORK_POSTPONEMENT_REJECTED"
  | "WORK_RESCHEDULED"
  | "WORK_STARTED"
  | "WORK_DELAYED"
  | "ISSUE_RESOLVED"
  | "SYSTEM";

export interface NotificationItem {
  id: string;
  recipientId: string;
  type: NotificationType;
  title: string;
  message: string;
  issueId?: string;
  proposalId?: string;
  metadata?: Record<string, unknown>;
  isRead: boolean;
  readAt?: string;
  createdAt: string;
}

export interface GetNotificationsResponse {
  success: boolean;
  message?: string;
  data: {
    notifications: NotificationItem[];
    unreadCount: number;
    pagination: {
      totalItems: number;
      page: number;
      pageSize: number;
      totalPages: number;
    };
  };
}

export interface MarkAsReadResponse {
  success: boolean;
  message?: string;
  data: {
    id: string;
    isRead: boolean;
    readAt?: string;
  };
}

export interface MarkAllAsReadResponse {
  success: boolean;
  message?: string;
  data: {
    updatedCount: number;
  };
}

export type NotificationSocketStatus =
  | "disconnected"
  | "connecting"
  | "connected"
  | "reconnecting"
  | "error";

export type NotificationSyncPayload =
  | { type: "MARK_READ"; userId: string; id: string }
  | { type: "MARK_ALL_READ"; userId: string };

export type NotificationSyncMessage = NotificationSyncPayload & {
  sourceId: string;
};

