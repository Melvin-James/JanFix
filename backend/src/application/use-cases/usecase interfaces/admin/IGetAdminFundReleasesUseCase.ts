import type { PaginatedResult } from "../../../../shared/types/Pagination.ts";
import type { AdminFundReleaseItemDTO } from "../../../dto/admin/AdminFundReleaseDTO.ts";

export interface AdminFundReleasesFilters {
    search?: string | undefined;
}

export interface IGetAdminFundReleasesUseCase {
    execute(
        page?: number,
        pageSize?: number,
        filters?: AdminFundReleasesFilters
    ): Promise<PaginatedResult<AdminFundReleaseItemDTO>>;
}
