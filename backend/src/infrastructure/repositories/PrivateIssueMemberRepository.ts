import { Types } from "mongoose";
import type {
    AddPrivateIssueMembersResult,
    IPrivateIssueMemberRepository,
} from "../../domain/interface/IPrivateIssueMemberRepository.ts";
import type {
    PrivateIssueMember,
    PrivateIssueMemberWithUser,
} from "../../domain/entities/PrivateIssueMember.ts";
import { PrivateIssueMemberModel } from "../models/PrivateIssueMemberModel.ts";
import { PrivateIssueMemberMapper } from "../mappers/PrivateIssueMemberMapper.ts";

export class PrivateIssueMemberRepository implements IPrivateIssueMemberRepository {
    async addMembers(
        issueId: string,
        userIds: string[],
        addedBy: string
    ): Promise<AddPrivateIssueMembersResult> {
        const uniqueIds = Array.from(new Set(userIds)).filter((id) => Types.ObjectId.isValid(id));
        if (uniqueIds.length === 0 || !Types.ObjectId.isValid(issueId) || !Types.ObjectId.isValid(addedBy)) {
            return { addedUserIds: [], alreadyMemberUserIds: [] };
        }

        const issueObjectId = new Types.ObjectId(issueId);
        const addedByObjectId = new Types.ObjectId(addedBy);

        const existingDocs = await PrivateIssueMemberModel.find({
            issueId: issueObjectId,
            userId: { $in: uniqueIds.map((id) => new Types.ObjectId(id)) },
        }).select("userId").lean();

        const existingSet = new Set(existingDocs.map((d) => d.userId.toString()));
        const toInsert = uniqueIds.filter((id) => !existingSet.has(id));
        const alreadyMemberUserIds = uniqueIds.filter((id) => existingSet.has(id));
        const addedUserIds: string[] = [];

        if (toInsert.length > 0) {
            const now = new Date();
            const docs = toInsert.map((uid) => ({
                issueId: issueObjectId,
                userId: new Types.ObjectId(uid),
                addedBy: addedByObjectId,
                addedAt: now,
            }));

            try {
                const inserted = await PrivateIssueMemberModel.insertMany(docs, { ordered: false });
                for (const doc of inserted) {
                    addedUserIds.push(doc.userId.toString());
                }
            } catch (error: unknown) {
                // Handle concurrent duplicate key inserts (ordered: false inserts non-duplicates)
                if (
                    typeof error === "object" &&
                    error !== null &&
                    "insertedDocs" in error &&
                    Array.isArray((error as { insertedDocs: Array<{ userId: Types.ObjectId }> }).insertedDocs)
                ) {
                    const insertedDocs = (error as { insertedDocs: Array<{ userId: Types.ObjectId }> }).insertedDocs;
                    const insertedSet = new Set(insertedDocs.map((d) => d.userId.toString()));
                    for (const uid of toInsert) {
                        if (insertedSet.has(uid)) {
                            addedUserIds.push(uid);
                        } else {
                            alreadyMemberUserIds.push(uid);
                        }
                    }
                } else {
                    throw error;
                }
            }
        }

        return { addedUserIds, alreadyMemberUserIds };
    }

    async isMember(issueId: string, userId: string): Promise<boolean> {
        if (!Types.ObjectId.isValid(issueId) || !Types.ObjectId.isValid(userId)) {
            return false;
        }
        const doc = await PrivateIssueMemberModel.findOne({
            issueId: new Types.ObjectId(issueId),
            userId: new Types.ObjectId(userId),
        }).lean();
        return Boolean(doc);
    }

    async getMemberUserIds(issueId: string): Promise<string[]> {
        if (!Types.ObjectId.isValid(issueId)) {
            return [];
        }
        const docs = await PrivateIssueMemberModel.find({
            issueId: new Types.ObjectId(issueId),
        }).select("userId").lean();
        return docs.map((d) => d.userId.toString());
    }

    async getIssueIdsForUser(userId: string): Promise<string[]> {
        if (!Types.ObjectId.isValid(userId)) {
            return [];
        }
        const docs = await PrivateIssueMemberModel.find({
            userId: new Types.ObjectId(userId),
        }).select("issueId").lean();
        return docs.map((d) => d.issueId.toString());
    }

    async getMembersWithUserDetails(issueId: string): Promise<PrivateIssueMemberWithUser[]> {
        if (!Types.ObjectId.isValid(issueId)) {
            return [];
        }
        const docs = await PrivateIssueMemberModel.find({
            issueId: new Types.ObjectId(issueId),
        })
            .sort({ addedAt: -1 })
            .populate("userId", "fullName providerProfile.documents.profileImage")
            .lean();

        return docs.map((d) => {
            const populatedUser = d.userId as unknown as {
                _id?: Types.ObjectId;
                fullName?: string;
                providerProfile?: { documents?: { profileImage?: { url?: string } } };
            };
            return {
                id: d._id.toString(),
                issueId: d.issueId.toString(),
                userId: populatedUser?._id ? populatedUser._id.toString() : String(d.userId),
                fullName: populatedUser?.fullName || "JanFix Member",
                profileImage: populatedUser?.providerProfile?.documents?.profileImage?.url,
                addedBy: d.addedBy.toString(),
                addedAt: d.addedAt,
            };
        });
    }

    async findByIssueAndUser(issueId: string, userId: string): Promise<PrivateIssueMember | null> {
        if (!Types.ObjectId.isValid(issueId) || !Types.ObjectId.isValid(userId)) {
            return null;
        }
        const doc = await PrivateIssueMemberModel.findOne({
            issueId: new Types.ObjectId(issueId),
            userId: new Types.ObjectId(userId),
        });
        return doc ? PrivateIssueMemberMapper.toEntity(doc) : null;
    }
}
