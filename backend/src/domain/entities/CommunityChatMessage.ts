export type CommunityChatMessageType = "TEXT" | "SYSTEM";

export interface CommunityChatMessage {
    id?: string;
    roomId: string;
    issueId: string;
    senderId: string;
    senderName?: string | undefined;
    message: string;
    messageType: CommunityChatMessageType;
    clientMessageId?: string | undefined;
    createdAt?: Date;
}
