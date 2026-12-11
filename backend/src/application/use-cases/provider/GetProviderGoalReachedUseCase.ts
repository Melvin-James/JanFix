import type { IIssueRepository } from "../../../domain/interface/IIssueRepository.ts";
import type { IStorageService } from "../../services/IStorageService.ts";
import type { PaginatedResult } from "../../../shared/types/Pagination.ts";
import type { IssueResponseDTO } from "../../dto/issue/IssueResponseDTO.ts";
import type {
    IGetProviderGoalReachedUseCase,
    ProviderGoalReachedFilters,
} from "../usecase interfaces/provider/IGetProviderGoalReachedUseCase.ts";
import { IssueAppMapper } from "../../mappers/IssueAppMapper.ts";
import { ProposalAppMapper } from "../../mappers/ProposalAppMapper.ts";
import { refreshUploadedFileUrls } from "../../services/refreshUploadedFileUrls.ts";

export class GetProviderGoalReachedUseCase implements IGetProviderGoalReachedUseCase {
    constructor(
        private readonly _issueRepository: IIssueRepository,
        private readonly _storageService: IStorageService
    ) {}

    async execute(
        providerUserId: string,
        page = 1,
        pageSize = 10,
        filters?: ProviderGoalReachedFilters
    ): Promise<PaginatedResult<IssueResponseDTO>> {
        const paginated = await this._issueRepository.findProviderGoalReachedIssues(
            providerUserId,
            page,
            pageSize,
            filters
        );

        const urlCache = new Map<string, string>();

        const items: IssueResponseDTO[] = await Promise.all(
            paginated.items.map(async ({ issue, selectedProposal }) => {
                const response = IssueAppMapper.toResponse(issue, {
                    includeRejectionReason: false,
                });
                const refreshedImages = await refreshUploadedFileUrls(
                    response.images,
                    this._storageService,
                    urlCache
                );

                return {
                    ...response,
                    images: refreshedImages,
                    selectedProposal: ProposalAppMapper.toPublicSelectedProposal(selectedProposal),
                };
            })
        );

        return {
            items,
            pagination: paginated.pagination,
        };
    }
}

export default GetProviderGoalReachedUseCase;
