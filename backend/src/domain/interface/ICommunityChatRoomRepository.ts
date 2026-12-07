import type { CommunityChatRoom } from "../entities/CommunityChatRoom.ts";

export interface ICommunityChatRoomRepository {
    findByIssueId(issueId: string): Promise<CommunityChatRoom | null>;
    findOrCreateByIssueId(issueId: string): Promise<CommunityChatRoom>;
    updateLastMessageAt(roomId: string, timestamp: Date): Promise<void>;
    archiveByIssueId(issueId: string, archivedAt?: Date): Promise<CommunityChatRoom | null>;
}
