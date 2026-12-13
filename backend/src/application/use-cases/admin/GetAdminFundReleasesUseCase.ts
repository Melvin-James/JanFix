import type { IIssueRepository } from "../../../domain/interface/IIssueRepository.ts";
import type { IStorageService } from "../../services/IStorageService.ts";
import type { PaginatedResult } from "../../../shared/types/Pagination.ts";
import type { AdminFundReleaseItemDTO } from "../../dto/admin/AdminFundReleaseDTO.ts";
import type {
    AdminFundReleasesFilters,
    IGetAdminFundReleasesUseCase,
} from "../usecase interfaces/admin/IGetAdminFundReleasesUseCase.ts";
import { AdminProviderReleaseMapper } from "../../mappers/AdminProviderReleaseMapper.ts";

export class GetAdminFundReleasesUseCase implements IGetAdminFundReleasesUseCase {
    constructor(
        private readonly _issueRepository: IIssueRepository,
        private readonly _storageService: IStorageService
    ) {}

    async execute(
        page = 1,
        pageSize = 10,
        filters?: AdminFundReleasesFilters
    ): Promise<PaginatedResult<AdminFundReleaseItemDTO>> {
        const paginated = await this._issueRepository.findAdminFundReleaseIssues(
            page,
            pageSize,
            filters
        );

        const urlCache = new Map<string, string>();

        const items: AdminFundReleaseItemDTO[] = await Promise.all(
            paginated.items.map((entry) =>
                AdminProviderReleaseMapper.toItemDTO(entry, this._storageService, urlCache)
            )
        );

        return {
            items,
            pagination: paginated.pagination,
        };
    }
}

export default GetAdminFundReleasesUseCase;
