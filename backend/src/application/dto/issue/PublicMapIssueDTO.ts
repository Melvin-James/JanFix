import type { IssueStatus } from "../../../domain/enums/IssueStatus.ts";

export interface PublicMapIssueLocationDTO {
    coordinates: {
        latitude: number;
        longitude: number;
    };
    locality?: string | undefined;
    city?: string | undefined;
}

export interface PublicMapIssueDTO {
    id: string;
    title: string;
    categoryId: string;
    categoryName: string;
    status: IssueStatus;
    location: PublicMapIssueLocationDTO;
    isCommunityIssue: boolean;
    createdAt?: string | undefined;
    updatedAt?: string | undefined;
}

export interface PublicMapSummaryDTO {
    total: number;
    reported: number;
    verified: number;
    inProgress: number;
    resolved: number;
}

export interface PublicMapIssuesResponseDTO {
    issues: PublicMapIssueDTO[];
    summary: PublicMapSummaryDTO;
    totalMatching: number;
}
