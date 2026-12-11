import type { PaginatedResult } from "../../../../shared/types/Pagination.ts";
import type { IssueResponseDTO } from "../../../dto/issue/IssueResponseDTO.ts";

export interface ProviderGoalReachedFilters {
    search?: string | undefined;
}

export interface IGetProviderGoalReachedUseCase {
    execute(
        providerUserId: string,
        page?: number,
        pageSize?: number,
        filters?: ProviderGoalReachedFilters
    ): Promise<PaginatedResult<IssueResponseDTO>>;
}
