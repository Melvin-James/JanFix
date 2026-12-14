import type { IssueResponseDTO } from "../issue/IssueResponseDTO.ts";

export interface ProviderIssueResponseDTO extends IssueResponseDTO {
    hasSubmittedProposal: boolean;
    proposalCount: number;
    isSelectedProvider?: boolean;
    // Preserved backward compatibility alias during migration
    hasExpressedInterest?: boolean;
}
