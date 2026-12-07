import type { ICommunityChatRoomRepository } from "../../../domain/interface/ICommunityChatRoomRepository.ts";
import type { CommunityChatRoom } from "../../../domain/entities/CommunityChatRoom.ts";

export class ArchiveCommunityChatUseCase {
    constructor(private readonly _chatRoomRepository: ICommunityChatRoomRepository) {}

    async execute(issueId: string, archivedAt: Date = new Date()): Promise<CommunityChatRoom | null> {
        return this._chatRoomRepository.archiveByIssueId(issueId, archivedAt);
    }
}
