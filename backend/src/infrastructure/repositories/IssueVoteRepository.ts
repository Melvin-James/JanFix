import { Types, type PipelineStage } from "mongoose";
import type {
    IIssueVoteRepository,
    IssueVoteSummary,
} from "../../domain/interface/IIssueVoteRepository.ts";
import type { IssueVote } from "../../domain/entities/IssueVote.ts";
import { IssueVoteModel } from "../models/IssueVoteModel.ts";
import { IssueVoteMapper } from "../mappers/IssueVoteMapper.ts";
import { BaseRepository } from "./base/BaseRepository.ts";

interface IssueVoteSummaryAggregateRow {
    _id: Types.ObjectId;
    upvoteCount: number;
    hasUpvoted: boolean;
}

export class IssueVoteRepository extends BaseRepository<IssueVote> implements IIssueVoteRepository {
    constructor() {
        super(IssueVoteModel, IssueVoteMapper.toEntity);
    }

    async addVote(issueId: string, userId: string): Promise<boolean> {
        try {
            await IssueVoteModel.create({
                issueId: new Types.ObjectId(issueId),
                userId: new Types.ObjectId(userId),
            });
            return true;
        } catch (error: unknown) {
            const mongoError = error as { code?: number; name?: string };
            // Code 11000 indicates a duplicate key violation on { issueId: 1, userId: 1 }
            if (mongoError.code === 11000) {
                return false;
            }
            throw error;
        }
    }

    async removeVote(issueId: string, userId: string): Promise<boolean> {
        const result = await IssueVoteModel.deleteOne({
            issueId: new Types.ObjectId(issueId),
            userId: new Types.ObjectId(userId),
        });
        return (result.deletedCount ?? 0) > 0;
    }

    async hasUserVoted(issueId: string, userId: string): Promise<boolean> {
        const exists = await IssueVoteModel.exists({
            issueId: new Types.ObjectId(issueId),
            userId: new Types.ObjectId(userId),
        });
        return Boolean(exists);
    }

    async countByIssueId(issueId: string): Promise<number> {
        return await IssueVoteModel.countDocuments({
            issueId: new Types.ObjectId(issueId),
        });
    }

    async getVoteSummariesByIssueIds(
        issueIds: string[],
        userId?: string
    ): Promise<Map<string, IssueVoteSummary>> {
        const uniqueValidIds = Array.from(
            new Set(issueIds.filter((id) => Types.ObjectId.isValid(id)))
        );

        const summaryMap = new Map<string, IssueVoteSummary>();
        if (uniqueValidIds.length === 0) {
            return summaryMap;
        }

        for (const id of uniqueValidIds) {
            summaryMap.set(id, { upvoteCount: 0, hasUpvoted: false });
        }

        const issueObjectIds = uniqueValidIds.map((id) => new Types.ObjectId(id));
        const validUserObjectId =
            userId && Types.ObjectId.isValid(userId)
                ? new Types.ObjectId(userId)
                : null;

        const groupStage: PipelineStage.Group = {
            $group: {
                _id: "$issueId",
                upvoteCount: { $sum: 1 },
                ...(validUserObjectId
                    ? {
                          hasUpvotedCount: {
                              $sum: {
                                  $cond: [{ $eq: ["$userId", validUserObjectId] }, 1, 0],
                              },
                          },
                      }
                    : {}),
            },
        };

        const projectStage: PipelineStage.Project = {
            $project: {
                _id: 1,
                upvoteCount: 1,
                hasUpvoted: validUserObjectId
                    ? { $gt: ["$hasUpvotedCount", 0] }
                    : { $literal: false },
            },
        };

        const rows = await IssueVoteModel.aggregate<IssueVoteSummaryAggregateRow>([
            { $match: { issueId: { $in: issueObjectIds } } },
            groupStage,
            projectStage,
        ]);

        for (const row of rows) {
            summaryMap.set(row._id.toString(), {
                upvoteCount: row.upvoteCount,
                hasUpvoted: Boolean(row.hasUpvoted),
            });
        }

        return summaryMap;
    }
}
export default IssueVoteRepository;
