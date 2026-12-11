import type { IIssueRepository } from "../../../domain/interface/IIssueRepository.ts";
import type { IStorageService } from "../../services/IStorageService.ts";
import type { PaginatedResult } from "../../../shared/types/Pagination.ts";
import type {
    AdminFundReleaseItemDTO,
    AdminFundReleaseProviderDTO,
} from "../../dto/admin/AdminFundReleaseDTO.ts";
import type {
    AdminFundReleasesFilters,
    IGetAdminFundReleasesUseCase,
} from "../usecase interfaces/admin/IGetAdminFundReleasesUseCase.ts";
import { IssueAppMapper } from "../../mappers/IssueAppMapper.ts";
import { ProposalAppMapper } from "../../mappers/ProposalAppMapper.ts";
import { refreshUploadedFileUrls } from "../../services/refreshUploadedFileUrls.ts";

export class GetAdminFundReleasesUseCase implements IGetAdminFundReleasesUseCase {
    constructor(
        private readonly _issueRepository: IIssueRepository,
        private readonly _storageService: IStorageService
    ) {}

    private async _resolveUrl(
        key: string | undefined,
        fallbackUrl: string | undefined,
        urlCache: Map<string, string>
    ): Promise<string | undefined> {
        if (!key) return fallbackUrl;
        if (urlCache.has(key)) return urlCache.get(key);
        try {
            const signed = await this._storageService.getPresignedUrl(key);
            urlCache.set(key, signed);
            return signed;
        } catch {
            return fallbackUrl;
        }
    }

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
            paginated.items.map(async ({ issue, selectedProposal, providerUser }) => {
                const response = IssueAppMapper.toResponse(issue, {
                    includeRejectionReason: false,
                });
                const refreshedImages = await refreshUploadedFileUrls(
                    response.images,
                    this._storageService,
                    urlCache
                );

                let selectedProvider: AdminFundReleaseProviderDTO | undefined = undefined;
                if (providerUser) {
                    const organizationName = providerUser.providerProfile?.identity?.providerName;
                    const displayName =
                        organizationName || providerUser.fullName || "Service Provider";

                    const [profileImage, logo] = await Promise.all([
                        this._resolveUrl(
                            providerUser.providerProfile?.documents?.profileImage?.key,
                            providerUser.providerProfile?.documents?.profileImage?.url,
                            urlCache
                        ),
                        this._resolveUrl(
                            providerUser.providerProfile?.documents?.logo?.key,
                            providerUser.providerProfile?.documents?.logo?.url,
                            urlCache
                        ),
                    ]);

                    selectedProvider = {
                        id: providerUser.id || selectedProposal.providerId,
                        fullName: providerUser.fullName,
                        displayName,
                        providerType:
                            providerUser.providerProfile?.identity?.providerType ||
                            selectedProposal.providerType,
                        organizationName,
                        profileImage,
                        logo,
                        teamSize:
                            providerUser.providerProfile?.organizationProfile?.memberCount ||
                            providerUser.providerProfile?.volunteerGroupProfile?.memberCount,
                    };
                }

                return {
                    ...response,
                    images: refreshedImages,
                    selectedProposal: ProposalAppMapper.toPublicSelectedProposal(selectedProposal),
                    selectedProvider,
                };
            })
        );

        return {
            items,
            pagination: paginated.pagination,
        };
    }
}

export default GetAdminFundReleasesUseCase;
