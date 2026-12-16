import { IssueVisibility } from "../../domain/enums/IssueVisibility.ts";
import type { PublicMapRawRecord } from "../../domain/interface/IPublicIssueRepository.ts";
import {
    isPubliclyVisibleIssueStatus,
    isValidPublicCoordinates,
} from "../../domain/policies/publicIssuePolicy.ts";
import type { PublicMapIssueDTO } from "../dto/issue/PublicMapIssueDTO.ts";

function toTrimmedOptional(value?: string): string | undefined {
    if (typeof value !== "string") return undefined;
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
}

function toIsoOptional(value?: Date | string): string | undefined {
    if (!value) return undefined;
    const date = value instanceof Date ? value : new Date(value);
    return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

export class PublicMapIssueMapper {
    static toDTO(record: PublicMapRawRecord): PublicMapIssueDTO | null {
        if (record.visibility !== IssueVisibility.PUBLIC) {
            return null;
        }

        if (!isPubliclyVisibleIssueStatus(record.status)) {
            return null;
        }

        const lat = record.coordinates?.latitude;
        const lng = record.coordinates?.longitude;
        if (!isValidPublicCoordinates(lat, lng)) {
            return null;
        }

        const locality = toTrimmedOptional(record.locality);
        const city = toTrimmedOptional(record.city);
        const createdAt = toIsoOptional(record.createdAt);
        const updatedAt = toIsoOptional(record.updatedAt);

        return {
            id: record.id,
            title: record.title,
            categoryId: record.categoryId,
            categoryName: record.categoryName || "Civic Issue",
            status: record.status,
            location: {
                coordinates: {
                    latitude: lat as number,
                    longitude: lng as number,
                },
                ...(locality !== undefined ? { locality } : {}),
                ...(city !== undefined ? { city } : {}),
            },
            isCommunityIssue: Boolean(record.isCommunityIssue),
            ...(createdAt !== undefined ? { createdAt } : {}),
            ...(updatedAt !== undefined ? { updatedAt } : {}),
        };
    }
}
