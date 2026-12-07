import type { Document } from "mongoose";
import type { PrivateIssueMember } from "../../domain/entities/PrivateIssueMember.ts";
import type { PrivateIssueMemberDocument } from "../models/PrivateIssueMemberModel.ts";

export class PrivateIssueMemberMapper {
    static toEntity(doc: Document): PrivateIssueMember {
        const document = doc as PrivateIssueMemberDocument;
        return {
            id: document._id.toString(),
            issueId: document.issueId.toString(),
            userId: document.userId.toString(),
            addedBy: document.addedBy.toString(),
            addedAt: document.addedAt,
            createdAt: document.createdAt,
            updatedAt: document.updatedAt,
        };
    }
}
