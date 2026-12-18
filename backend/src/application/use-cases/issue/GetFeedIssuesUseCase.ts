import type { IIssueRepository, IssueFilters } from "../../../domain/interface/IIssueRepository.ts";
import type { IIssueVoteRepository } from "../../../domain/interface/IIssueVoteRepository.ts";
import type { IssueResponseDTO } from "../../dto/issue/IssueResponseDTO.ts";
import type { IStorageService } from "../../services/IStorageService.ts";
import { mapAndEnrichIssueList } from "../../services/enrichIssuesWithVoteSummaries.ts";
import type { IGetFeedIssuesUseCase } from "../usecase interfaces/issue/IGetFeedIssuesUseCase.ts";
import type { PaginatedResult } from "../../../shared/types/Pagination.ts";

export class GetFeedIssuesUseCase implements IGetFeedIssuesUseCase {
    constructor(
        private readonly _issueRepository: IIssueRepository,
        private readonly _storageService: IStorageService,
        private readonly _issueVoteRepository?: IIssueVoteRepository
    ) {}

    async execute(
        requestingUserId: string | undefined,
        page = 1,
        pageSize = 10,
        filters?: IssueFilters
    ): Promise<PaginatedResult<IssueResponseDTO>> {
        const paginated = await this._issueRepository.findFeedIssues(
            page,
            pageSize,
            filters,
            requestingUserId
        );

        const items = await mapAndEnrichIssueList(
            paginated.items,
            this._storageService,
            this._issueVoteRepository,
            requestingUserId
        );

        return {
            items,
            pagination: paginated.pagination,
        };
    }
}
