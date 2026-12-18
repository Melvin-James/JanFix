import type { Issue } from "../../domain/entities/Issue.ts";
import type { IIssueVoteRepository } from "../../domain/interface/IIssueVoteRepository.ts";
import type { IssueResponseDTO } from "../dto/issue/IssueResponseDTO.ts";
import { IssueAppMapper, type IssueAppMapperOptions } from "../mappers/IssueAppMapper.ts";
import type { IStorageService } from "./IStorageService.ts";
import { refreshUploadedFileUrls } from "./refreshUploadedFileUrls.ts";

/**
 * Maps persisted domain issues to response DTOs with refreshed image URLs
 * and batched upvote counts/user vote state (avoiding per-issue queries).
 */
export async function mapAndEnrichIssueList(
    issues: Issue[],
    storageService: IStorageService,
    issueVoteRepository?: IIssueVoteRepository,
    requestingUserId?: string,
    mapperOptions?: IssueAppMapperOptions
): Promise<IssueResponseDTO[]> {
    if (issues.length === 0) {
        return [];
    }

    const urlCache = new Map<string, string>();
    const issueIds = issues
        .map((issue) => issue.id)
        .filter((id): id is string => Boolean(id));

    const [mappedItems, voteSummaries] = await Promise.all([
        Promise.all(
            issues.map(async (issue) => {
                const response = IssueAppMapper.toResponse(issue, mapperOptions);
                return {
                    ...response,
                    images: await refreshUploadedFileUrls(response.images, storageService, urlCache),
                };
            })
        ),
        issueVoteRepository && issueIds.length > 0
            ? issueVoteRepository.getVoteSummariesByIssueIds(issueIds, requestingUserId)
            : Promise.resolve(null),
    ]);

    if (!voteSummaries) {
        return mappedItems;
    }

    return mappedItems.map((item) => {
        const summary = voteSummaries.get(item.id) ?? {
            upvoteCount: 0,
            hasUpvoted: false,
        };
        return {
            ...item,
            upvoteCount: summary.upvoteCount,
            hasUpvoted: summary.hasUpvoted,
        };
    });
}
