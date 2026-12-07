export type CommunityChatRoomStatus = "ACTIVE" | "ARCHIVED";

export interface CommunityChatRoom {
    id?: string;
    issueId: string;
    status: CommunityChatRoomStatus;
    lastMessageAt?: Date | undefined;
    archivedAt?: Date | undefined;
    createdAt?: Date;
    updatedAt?: Date;
}
