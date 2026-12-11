import type { Proposal } from "../../domain/entities/Proposal.ts";
import type { ProposalResponseDTO } from "../dto/proposal/ProposalResponseDTO.ts";
import type { PublicSelectedProposalDTO } from "../dto/issue/IssueResponseDTO.ts";
import { ProposalFundingType } from "../../domain/enums/ProposalFundingType.ts";

export class ProposalAppMapper {
    static toResponse(proposal: Proposal): ProposalResponseDTO {
        return {
            id: proposal.id || "",
            issueId: proposal.issueId,
            providerId: proposal.providerId,
            providerType: proposal.providerType,
            status: proposal.status,
            fundingType: proposal.fundingType,
            issueSnapshot: {
                title: proposal.issueSnapshot.title,
                description: proposal.issueSnapshot.description,
            },
            estimatedTeamSize: proposal.estimatedTeamSize,
            teamSize: proposal.estimatedTeamSize,
            estimatedDurationHours: proposal.estimatedDurationHours,
            durationHours: proposal.estimatedDurationHours,
            budgetItems: proposal.budgetItems.map((item) => ({
                id: item.id,
                heading: item.heading,
                amountPaise: item.amountPaise,
                amountRupees: item.amountPaise / 100,
            })),
            totalBudgetPaise: proposal.totalBudgetPaise,
            totalBudgetRupees: proposal.totalBudgetPaise / 100,
            totalBudget: proposal.totalBudgetPaise / 100,
            executionRoadmap: proposal.executionRoadmap.map((item) => ({
                id: item.id,
                heading: item.heading,
                description: item.description,
                startTime: item.startTime,
                endTime: item.endTime,
                order: item.order,
            })),
            ngoDetails: proposal.ngoDetails
                ? {
                    requiresFunding: proposal.ngoDetails.requiresFunding,
                    participationMode: proposal.ngoDetails.participationMode,
                    expectedParticipants: proposal.ngoDetails.expectedParticipants,
                    requiresCommunityChat: proposal.ngoDetails.requiresCommunityChat,
                }
                : undefined,
            submittedAt: proposal.submittedAt instanceof Date
                ? proposal.submittedAt.toISOString()
                : String(proposal.submittedAt),
            withdrawnAt: proposal.withdrawnAt
                ? proposal.withdrawnAt instanceof Date
                    ? proposal.withdrawnAt.toISOString()
                    : String(proposal.withdrawnAt)
                : undefined,
            createdAt: proposal.createdAt
                ? proposal.createdAt instanceof Date
                    ? proposal.createdAt.toISOString()
                    : String(proposal.createdAt)
                : undefined,
            updatedAt: proposal.updatedAt
                ? proposal.updatedAt instanceof Date
                    ? proposal.updatedAt.toISOString()
                    : String(proposal.updatedAt)
                : undefined,
        };
    }

    static toPublicSelectedProposal(proposal: Proposal): PublicSelectedProposalDTO {
        return {
            id: proposal.id || "",
            estimatedTeamSize: proposal.estimatedTeamSize,
            estimatedDurationHours: proposal.estimatedDurationHours,
            fundingType: proposal.fundingType || ProposalFundingType.COMMUNITY_FUNDING,
            budgetItems: (proposal.budgetItems || []).map((b) => ({
                id: b.id,
                heading: b.heading,
                amountPaise: b.amountPaise,
                amountRupees: b.amountPaise / 100,
            })),
            totalBudgetPaise: proposal.totalBudgetPaise,
            totalBudgetRupees: proposal.totalBudgetPaise / 100,
            executionRoadmap: (proposal.executionRoadmap || []).map((r) => ({
                id: r.id,
                heading: r.heading,
                description: r.description,
                startTime: r.startTime,
                endTime: r.endTime,
                order: r.order,
            })),
            ngoDetails: proposal.ngoDetails
                ? {
                    requiresFunding: proposal.ngoDetails.requiresFunding,
                    participationMode: proposal.ngoDetails.participationMode,
                    expectedParticipants: proposal.ngoDetails.expectedParticipants,
                    requiresCommunityChat: proposal.ngoDetails.requiresCommunityChat,
                }
                : undefined,
            submittedAt: proposal.submittedAt instanceof Date
                ? proposal.submittedAt.toISOString()
                : String(proposal.submittedAt),
        };
    }
}

