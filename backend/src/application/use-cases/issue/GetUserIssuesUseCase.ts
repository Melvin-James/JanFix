import type { IIssueRepository, IssueFilters } from "../../../domain/interface/IIssueRepository.ts";
import type { IIssueVoteRepository } from "../../../domain/interface/IIssueVoteRepository.ts";
import type { IStorageService } from "../../services/IStorageService.ts";
import { mapAndEnrichIssueList } from "../../services/enrichIssuesWithVoteSummaries.ts";
import type { IssueResponseDTO } from "../../dto/issue/IssueResponseDTO.ts";
import type { IGetUserIssuesUseCase } from "../usecase interfaces/issue/IGetUserIssuesUseCase.ts";
import type { PaginatedResult } from "../../../shared/types/Pagination.ts";

export class GetUserIssuesUseCase implements IGetUserIssuesUseCase {
    constructor(
        private readonly _issueRepository: IIssueRepository,
        private readonly _storageService: IStorageService,
        private readonly _issueVoteRepository?: IIssueVoteRepository
    ) {}

    async execute(
        userId: string,
        page = 1,
        pageSize = 10,
        filters?: IssueFilters
    ): Promise<PaginatedResult<IssueResponseDTO>> {
        const paginated = await this._issueRepository.findByUserId(userId, page, pageSize, filters);

        const items = await mapAndEnrichIssueList(
            paginated.items,
            this._storageService,
            this._issueVoteRepository,
            userId,
            { includeRejectionReason: true }
        );

        return {
            items,
            pagination: paginated.pagination,
        };
    }
}
