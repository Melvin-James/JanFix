import type { AdminFundReleaseIssueItem } from "../../domain/interface/IIssueRepository.ts";
import type { IStorageService } from "../services/IStorageService.ts";
import type {
    AdminFundReleaseItemDTO,
    AdminFundReleaseProviderDTO,
} from "../dto/admin/AdminFundReleaseDTO.ts";
import { IssueAppMapper } from "./IssueAppMapper.ts";
import { ProposalAppMapper } from "./ProposalAppMapper.ts";
import { refreshUploadedFileUrls } from "../services/refreshUploadedFileUrls.ts";

export class AdminProviderReleaseMapper {
    private static async _resolveUrl(
        key: string | undefined,
        fallbackUrl: string | undefined,
        storageService: IStorageService,
        urlCache: Map<string, string>
    ): Promise<string | undefined> {
        if (!key) return fallbackUrl;
        if (urlCache.has(key)) return urlCache.get(key);
        try {
            const signed = await storageService.getPresignedUrl(key);
            urlCache.set(key, signed);
            return signed;
        } catch {
            return fallbackUrl;
        }
    }

    static async toItemDTO(
        entry: AdminFundReleaseIssueItem,
        storageService: IStorageService,
        urlCache: Map<string, string>
    ): Promise<AdminFundReleaseItemDTO> {
        const { issue, selectedProposal, providerUser } = entry;
        const response = IssueAppMapper.toResponse(issue, {
            includeRejectionReason: false,
        });

        const [refreshedImages, refreshedProofs] = await Promise.all([
            refreshUploadedFileUrls(response.images, storageService, urlCache),
            response.executionDetails?.completionProofs?.length
                ? refreshUploadedFileUrls(
                      response.executionDetails.completionProofs,
                      storageService,
                      urlCache
                  )
                : Promise.resolve(undefined),
        ]);

        let selectedProvider: AdminFundReleaseProviderDTO | undefined = undefined;
        if (providerUser) {
            const organizationName = providerUser.providerProfile?.identity?.providerName;
            const displayName =
                organizationName || providerUser.fullName || "Service Provider";

            const [profileImage, logo] = await Promise.all([
                this._resolveUrl(
                    providerUser.providerProfile?.documents?.profileImage?.key,
                    providerUser.providerProfile?.documents?.profileImage?.url,
                    storageService,
                    urlCache
                ),
                this._resolveUrl(
                    providerUser.providerProfile?.documents?.logo?.key,
                    providerUser.providerProfile?.documents?.logo?.url,
                    storageService,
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
            ...(response.executionDetails
                ? {
                    executionDetails: {
                        ...response.executionDetails,
                        ...(refreshedProofs ? { completionProofs: refreshedProofs } : {}),
                    },
                }
                : {}),
            selectedProposal: ProposalAppMapper.toPublicSelectedProposal(selectedProposal),
            selectedProvider,
        };
    }
}
