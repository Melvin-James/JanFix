import type { IGetCommunityActivityStatusUseCase } from "../usecase interfaces/issue/IGetCommunityActivityStatusUseCase.ts";
import type { CommunityActivityStatusResponseDTO } from "../../dto/issue/CommunityActivityRegistrationDTO.ts";
import type { ICommunityActivityRegistrationRepository } from "../../../domain/interface/ICommunityActivityRegistrationRepository.ts";
import type { IIssueRepository } from "../../../domain/interface/IIssueRepository.ts";
import type { IProposalRepository } from "../../../domain/interface/IProposalRepository.ts";
import { IssueStatus } from "../../../domain/enums/IssueStatus.ts";
import ApiError from "../../../shared/utils/apiError.ts";
import { HttpStatusCode } from "../../../shared/enums/HttpStatusCode.ts";
import { AppMessages } from "../../../shared/constants/messages.ts";

export class GetCommunityActivityStatusUseCase implements IGetCommunityActivityStatusUseCase {
    constructor(
        private readonly _registrationRepo: ICommunityActivityRegistrationRepository,
        private readonly _issueRepo: IIssueRepository,
        private readonly _proposalRepo: IProposalRepository
    ) {}

    async execute(
        issueId: string,
        userId?: string
    ): Promise<CommunityActivityStatusResponseDTO> {
        const issue = await this._issueRepo.findById(issueId);
        if (!issue) {
            throw new ApiError(HttpStatusCode.NOT_FOUND, AppMessages.ERROR.ISSUE_NOT_FOUND);
        }

        if (!issue.isCommunityIssue) {
            return {
                isRegistered: false,
                currentParticipants: 0,
                maxCapacity: 0,
                remainingSlots: 0,
                isRegistrationOpen: false,
                requiresCommunityChat: false,
            };
        }

        let maxCapacity = 0;
        let requiresCommunityChat = false;

        if (issue.selectedProposalId) {
            const proposal = await this._proposalRepo.findById(issue.selectedProposalId);
            if (proposal?.ngoDetails) {
                maxCapacity = proposal.ngoDetails.expectedParticipants || 0;
                requiresCommunityChat = Boolean(proposal.ngoDetails.requiresCommunityChat);
            }
        }

        const currentParticipants = issue.communityParticipantCount ?? 0;
        const remainingSlots = Math.max(0, maxCapacity - currentParticipants);
        const eligibleStatuses = [IssueStatus.FUNDRAISING, IssueStatus.PLANNED, IssueStatus.ONGOING];
        const isRegistrationOpen = eligibleStatuses.includes(issue.status) && remainingSlots > 0;

        let isRegistered = false;
        let registeredAt: string | undefined = undefined;

        if (userId) {
            const userReg = await this._registrationRepo.findByIssueAndUser(issueId, userId);
            if (userReg) {
                isRegistered = true;
                registeredAt = userReg.registeredAt.toISOString();
            }
        }

        return {
            isRegistered,
            currentParticipants,
            maxCapacity,
            remainingSlots,
            isRegistrationOpen,
            requiresCommunityChat,
            registeredAt,
        };
    }
}
