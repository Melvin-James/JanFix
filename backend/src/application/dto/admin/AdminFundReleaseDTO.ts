import type { IssueResponseDTO, PublicProviderProfileDTO } from "../issue/IssueResponseDTO.ts";

export interface AdminFundReleaseProviderDTO extends PublicProviderProfileDTO {
    displayName: string;
}

export interface AdminFundReleaseItemDTO extends IssueResponseDTO {
    selectedProvider?: AdminFundReleaseProviderDTO | undefined;
}
