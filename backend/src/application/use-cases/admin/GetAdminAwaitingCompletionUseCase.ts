import { Types } from "mongoose";
import type {
    AdminAwaitingCompletionFilters,
    IIssueRepository,
} from "../../../domain/interface/IIssueRepository.ts";
import type { IStorageService } from "../../services/IStorageService.ts";
import type { PaginatedResult } from "../../../shared/types/Pagination.ts";
import type {
    AdminAwaitingCompletionItemDTO,
    OperationalSupportTransactionSummaryDTO,
} from "../../dto/admin/AdminProviderReleasesDTO.ts";
import { AdminProviderReleaseMapper } from "../../mappers/AdminProviderReleaseMapper.ts";
import { ProviderWalletTransactionModel } from "../../../infrastructure/models/ProviderWalletTransactionModel.ts";

export class GetAdminAwaitingCompletionUseCase {
    constructor(
        private readonly _issueRepository: IIssueRepository,
        private readonly _storageService: IStorageService
    ) {}

    async execute(
        page = 1,
        pageSize = 10,
        filters?: AdminAwaitingCompletionFilters
    ): Promise<PaginatedResult<AdminAwaitingCompletionItemDTO>> {
        const paginated = await this._issueRepository.findAdminAwaitingCompletionIssues(
            page,
            pageSize,
            filters
        );

        const issueObjectIds = paginated.items
            .map((entry) => entry.issue.id)
            .filter((id): id is string => typeof id === "string" && Types.ObjectId.isValid(id))
            .map((id) => new Types.ObjectId(id));

        const txMap = new Map<string, OperationalSupportTransactionSummaryDTO>();

        if (issueObjectIds.length > 0) {
            const txDocs = await ProviderWalletTransactionModel.find({
                issueId: { $in: issueObjectIds },
                type: "OPERATIONAL_SUPPORT",
            })
                .populate("releasedBy", "fullName")
                .lean();

            for (const tx of txDocs) {
                const releasedByPop = tx.releasedBy as unknown as
                    | { _id?: Types.ObjectId; fullName?: string }
                    | Types.ObjectId;
                const releasedById =
                    releasedByPop && typeof releasedByPop === "object" && "_id" in releasedByPop && releasedByPop._id
                        ? releasedByPop._id.toString()
                        : tx.releasedBy.toString();
                const releasedByName =
                    releasedByPop && typeof releasedByPop === "object" && "fullName" in releasedByPop && releasedByPop.fullName
                        ? releasedByPop.fullName
                        : "JanFix Admin";

                txMap.set(tx.issueId.toString(), {
                    id: tx._id.toString(),
                    amountPaise: tx.amountPaise,
                    amountRupees: tx.amountPaise / 100,
                    status: tx.status,
                    description: tx.description,
                    createdAt: tx.createdAt instanceof Date
                        ? tx.createdAt.toISOString()
                        : String(tx.createdAt),
                    releasedById,
                    releasedByName,
                });
            }
        }

        const urlCache = new Map<string, string>();
        const items: AdminAwaitingCompletionItemDTO[] = await Promise.all(
            paginated.items.map(async (entry) => {
                const baseItem = await AdminProviderReleaseMapper.toItemDTO(
                    entry,
                    this._storageService,
                    urlCache
                );
                return {
                    ...baseItem,
                    operationalSupportTransaction: entry.issue.id
                        ? txMap.get(entry.issue.id)
                        : undefined,
                };
            })
        );

        return {
            items,
            pagination: paginated.pagination,
        };
    }
}
