import type { IGetCommunityActivityStatusUseCase } from "../usecase interfaces/issue/IGetCommunityActivityStatusUseCase.ts";
import type { CommunityActivityStatusResponseDTO } from "../../dto/issue/CommunityActivityRegistrationDTO.ts";
import type { ICommunityActivityRegistrationRepository } from "../../../domain/interface/ICommunityActivityRegistrationRepository.ts";
import type { IIssueRepository } from "../../../domain/interface/IIssueRepository.ts";
import type { IProposalRepository } from "../../../domain/interface/IProposalRepository.ts";
import type { PrivateIssueAccessPolicy } from "../../services/PrivateIssueAccessPolicy.ts";
import { ProposalStatus } from "../../../domain/enums/ProposalStatus.ts";
import { NgoParticipationMode } from "../../../domain/enums/NgoParticipationMode.ts";
import { evaluateCommunityActivityRegistrationEligibility } from "../../../domain/policies/communityActivityRegistrationPolicy.ts";
import ApiError from "../../../shared/utils/apiError.ts";
import { HttpStatusCode } from "../../../shared/enums/HttpStatusCode.ts";
import { AppMessages } from "../../../shared/constants/messages.ts";

export class GetCommunityActivityStatusUseCase implements IGetCommunityActivityStatusUseCase {
    constructor(
        private readonly _registrationRepo: ICommunityActivityRegistrationRepository,
        private readonly _issueRepo: IIssueRepository,
        private readonly _proposalRepo: IProposalRepository,
        private readonly _privateAccessPolicy?: PrivateIssueAccessPolicy
    ) {}

    async execute(
        issueId: string,
        userId?: string
    ): Promise<CommunityActivityStatusResponseDTO> {
        const issue = await this._issueRepo.findById(issueId);
        if (!issue) {
            throw new ApiError(HttpStatusCode.NOT_FOUND, AppMessages.ERROR.ISSUE_NOT_FOUND);
        }

        if (this._privateAccessPolicy) {
            await this._privateAccessPolicy.assertCanViewIssue(issue, userId);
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
        const proposal = issue.selectedProposalId
            ? await this._proposalRepo.findById(issue.selectedProposalId)
            : null;

        if (
            proposal &&
            proposal.status === ProposalStatus.SELECTED &&
            proposal.issueId === issue.id &&
            proposal.ngoDetails?.participationMode === NgoParticipationMode.OPEN_COMMUNITY
        ) {
            maxCapacity = proposal.ngoDetails.expectedParticipants || 0;
            requiresCommunityChat = Boolean(proposal.ngoDetails.requiresCommunityChat);
        }

        const currentParticipants = issue.communityParticipantCount ?? 0;
        const remainingSlots = Math.max(0, maxCapacity - currentParticipants);
        const eligibility = evaluateCommunityActivityRegistrationEligibility({
            issue,
            proposal,
        });
        const isRegistrationOpen = eligibility.eligible && remainingSlots > 0;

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
