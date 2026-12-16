import type { IssueStatus } from "../enums/IssueStatus.ts";
import type { IssueVisibility } from "../enums/IssueVisibility.ts";
import type { PublicMapStatusGroup } from "../policies/publicIssuePolicy.ts";
import type { PublicMapSummaryDTO } from "../../application/dto/issue/PublicMapIssueDTO.ts";
import type { PublicIssueStatsDTO } from "../../application/dto/issue/PublicIssueStatsDTO.ts";

export interface PublicMapQueryFilters {
    statusGroup?: PublicMapStatusGroup | "ALL" | undefined;
    category?: string | undefined;
    limit?: number | undefined;
}

export interface PublicMapRawRecord {
    id: string;
    title: string;
    categoryId: string;
    categoryName: string;
    visibility: IssueVisibility;
    status: IssueStatus;
    coordinates: {
        latitude?: number | undefined;
        longitude?: number | undefined;
    };
    locality?: string | undefined;
    city?: string | undefined;
    isCommunityIssue: boolean;
    createdAt?: Date | string | undefined;
    updatedAt?: Date | string | undefined;
}

export interface PublicMapQueryResult {
    records: PublicMapRawRecord[];
    totalMatching: number;
    summary: PublicMapSummaryDTO;
}

export interface IPublicIssueRepository {
    findPublicMapIssues(filters?: PublicMapQueryFilters): Promise<PublicMapQueryResult>;
    getPublicIssueStats(): Promise<PublicIssueStatsDTO>;
}
