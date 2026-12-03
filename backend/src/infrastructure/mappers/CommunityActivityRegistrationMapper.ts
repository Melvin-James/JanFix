import type { Document } from "mongoose";
import type { CommunityActivityRegistration } from "../../domain/entities/CommunityActivityRegistration.ts";
import type { CommunityActivityRegistrationDocument } from "../models/CommunityActivityRegistrationModel.ts";

export class CommunityActivityRegistrationMapper {
    static toEntity(doc: Document): CommunityActivityRegistration {
        const document = doc as CommunityActivityRegistrationDocument;
        return {
            id: document._id.toString(),
            issueId: document.issueId.toString(),
            userId: document.userId.toString(),
            registeredAt: document.registeredAt,
            createdAt: document.createdAt,
            updatedAt: document.updatedAt,
        };
    }
}
