import type {
    AdminReleaseHistoryFilters,
    IProviderWalletRepository,
} from "../../../domain/interface/IProviderWalletRepository.ts";
import type { PaginatedResult } from "../../../shared/types/Pagination.ts";
import type { AdminReleaseHistoryItemDTO } from "../../dto/admin/AdminProviderReleasesDTO.ts";

export class GetAdminReleaseHistoryUseCase {
    constructor(private readonly _walletRepository: IProviderWalletRepository) {}

    async execute(
        page = 1,
        pageSize = 10,
        filters?: AdminReleaseHistoryFilters
    ): Promise<PaginatedResult<AdminReleaseHistoryItemDTO>> {
        const paginated = await this._walletRepository.findAdminReleaseHistory(
            page,
            pageSize,
            filters
        );

        return {
            items: paginated.items.map((item) => ({
                id: item.id,
                type: item.type,
                direction: item.direction,
                status: item.status,
                amountPaise: item.amountPaise,
                amountRupees: item.amountPaise / 100,
                description: item.description,
                createdAt: item.createdAt instanceof Date
                    ? item.createdAt.toISOString()
                    : String(item.createdAt),
                proposalId: item.proposalId,
                provider: item.provider,
                issue: item.issue,
                releasedBy: item.releasedBy,
            })),
            pagination: paginated.pagination,
        };
    }
}
