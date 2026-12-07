import { Types } from "mongoose";
import type { CommunityChatRoom } from "../../domain/entities/CommunityChatRoom.ts";
import type { ICommunityChatRoomRepository } from "../../domain/interface/ICommunityChatRoomRepository.ts";
import { CommunityChatRoomModel } from "../models/CommunityChatRoomModel.ts";
import { CommunityChatRoomMapper } from "../mappers/CommunityChatRoomMapper.ts";

export class CommunityChatRoomRepository implements ICommunityChatRoomRepository {
    async findByIssueId(issueId: string): Promise<CommunityChatRoom | null> {
        if (!Types.ObjectId.isValid(issueId)) {
            return null;
        }
        const doc = await CommunityChatRoomModel.findOne({
            issueId: new Types.ObjectId(issueId),
        });
        return doc ? CommunityChatRoomMapper.toEntity(doc) : null;
    }

    async findOrCreateByIssueId(issueId: string): Promise<CommunityChatRoom> {
        const issueObjectId = new Types.ObjectId(issueId);
        try {
            const doc = await CommunityChatRoomModel.findOneAndUpdate(
                { issueId: issueObjectId },
                {
                    $setOnInsert: {
                        issueId: issueObjectId,
                        status: "ACTIVE",
                    },
                },
                {
                    upsert: true,
                    returnDocument: "after",
                }
            );
            if (!doc) {
                throw new Error("Failed to create or retrieve community chat room");
            }
            return CommunityChatRoomMapper.toEntity(doc);
        } catch (error: unknown) {
            if (
                typeof error === "object" &&
                error !== null &&
                "code" in error &&
                (error as { code: number }).code === 11000
            ) {
                const existing = await CommunityChatRoomModel.findOne({ issueId: issueObjectId });
                if (existing) {
                    return CommunityChatRoomMapper.toEntity(existing);
                }
            }
            throw error;
        }
    }

    async updateLastMessageAt(roomId: string, timestamp: Date): Promise<void> {
        if (!Types.ObjectId.isValid(roomId)) return;
        await CommunityChatRoomModel.updateOne(
            { _id: new Types.ObjectId(roomId) },
            { $set: { lastMessageAt: timestamp } }
        );
    }

    async archiveByIssueId(issueId: string, archivedAt: Date = new Date()): Promise<CommunityChatRoom | null> {
        if (!Types.ObjectId.isValid(issueId)) {
            return null;
        }
        const issueObjectId = new Types.ObjectId(issueId);
        // Idempotent: only archive if not already ARCHIVED so archivedAt is never reset
        const updated = await CommunityChatRoomModel.findOneAndUpdate(
            { issueId: issueObjectId, status: { $ne: "ARCHIVED" } },
            {
                $set: {
                    status: "ARCHIVED",
                    archivedAt,
                },
            },
            { returnDocument: "after" }
        );
        if (updated) {
            return CommunityChatRoomMapper.toEntity(updated);
        }
        const existing = await CommunityChatRoomModel.findOne({ issueId: issueObjectId });
        return existing ? CommunityChatRoomMapper.toEntity(existing) : null;
    }
}
