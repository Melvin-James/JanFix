import type { ClientSession } from "mongoose";
import type { Issue } from "../entities/Issue.ts";
import type { PaginatedResult } from "../../shared/types/Pagination.ts";
import type { IssueStatus } from "../enums/IssueStatus.ts";
import type { IssueVisibility } from "../enums/IssueVisibility.ts";

export interface IssueFilters {
    status?: IssueStatus | string | undefined;
    visibility?: IssueVisibility | string | undefined;
    category?: string | undefined;
    search?: string | undefined;
    isCommunityIssue?: boolean | undefined;
}

export interface AdminIssueFilters {
    status?: IssueStatus | string | undefined;
    visibility?: IssueVisibility | string | undefined;
    category?: string | undefined;
    search?: string | undefined;
}

export interface ReviewEligibleIssueItem {
    issue: Issue;
    reporter: {
        id: string;
        fullName: string;
        email?: string | undefined;
    };
    category: {
        id: string;
        name: string;
    };
    upvoteCount: number;
    commentCount: number;
}

export interface IIssueRepository {
    create(issue: Partial<Issue>): Promise<Issue>;
    findById(id: string): Promise<Issue | null>;
    findByUserId(
        userId: string,
        page: number,
        pageSize: number,
        filters?: IssueFilters
    ): Promise<PaginatedResult<Issue>>;
    findAllPaginated(
        page: number,
        pageSize: number,
        filters?: IssueFilters
    ): Promise<PaginatedResult<Issue>>;
    findFeedIssues(
        page: number,
        pageSize: number,
        filters?: IssueFilters,
        requestingUserId?: string
    ): Promise<PaginatedResult<Issue>>;
    findProviderIssues(
        page: number,
        pageSize: number,
        providerCategoryIds: string[],
        filters?: { category?: string | undefined; search?: string | undefined; visibility?: string | undefined}
    ): Promise<PaginatedResult<Issue>>;
    findReviewEligibleIssues(
        page: number,
        pageSize: number,
        filters?: AdminIssueFilters,
        serverNow?: Date
    ): Promise<PaginatedResult<ReviewEligibleIssueItem>>;
    update(id: string, data: Partial<Issue>): Promise<Issue | null>;
    updateStatusIfEligible(
        id: string,
        newStatus: IssueStatus,
        allowedCurrentStatuses: IssueStatus[],
        rejectionReason?: string,
        serverNow?: Date
    ): Promise<Issue | null>;
    incrementRaisedAmount(
        issueId: string,
        amountPaise: number,
        session?: ClientSession,
        releaseReservedPaise?: number
    ): Promise<Issue | null>;
    reserveFunding(
        issueId: string,
        deltaPaise: number,
        session?: ClientSession
    ): Promise<Issue | null>;
    releaseReservedFunding(
        issueId: string,
        amountPaise: number,
        session?: ClientSession
    ): Promise<Issue | null>;
}
