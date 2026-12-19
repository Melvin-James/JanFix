import type { IRegisterCommunityActivityUseCase } from "../usecase interfaces/issue/IRegisterCommunityActivityUseCase.ts";
import type {
    RegisterCommunityActivityRequestDTO,
    RegisterCommunityActivityResponseDTO,
} from "../../dto/issue/CommunityActivityRegistrationDTO.ts";
import type { ICommunityActivityRegistrationRepository } from "../../../domain/interface/ICommunityActivityRegistrationRepository.ts";
import type { IProposalRepository } from "../../../domain/interface/IProposalRepository.ts";
import type { IIssueRepository } from "../../../domain/interface/IIssueRepository.ts";
import type { PrivateIssueAccessPolicy } from "../../services/PrivateIssueAccessPolicy.ts";
import { CommunityActivityRegistrationError } from "../../../domain/interface/ICommunityActivityRegistrationRepository.ts";
import { isCommunityActivityRegistrationStatusOpen } from "../../../domain/policies/communityActivityRegistrationPolicy.ts";
import ApiError from "../../../shared/utils/apiError.ts";
import { HttpStatusCode } from "../../../shared/enums/HttpStatusCode.ts";
import { AppMessages } from "../../../shared/constants/messages.ts";

export function normalizePhoneNumber(raw: string): string {
    const cleaned = raw.trim().replace(/[\s\-()]/g, "");
    if (cleaned.startsWith("+91") && cleaned.length === 13) {
        return cleaned.slice(3);
    }
    if (cleaned.startsWith("0") && cleaned.length === 11) {
        return cleaned.slice(1);
    }
    return cleaned;
}

export class RegisterCommunityActivityUseCase implements IRegisterCommunityActivityUseCase {
    constructor(
        private readonly _registrationRepo: ICommunityActivityRegistrationRepository,
        private readonly _issueRepo: IIssueRepository,
        private readonly _proposalRepo: IProposalRepository,
        private readonly _privateAccessPolicy?: PrivateIssueAccessPolicy
    ) {}

    async execute(
        dto: RegisterCommunityActivityRequestDTO
    ): Promise<RegisterCommunityActivityResponseDTO> {
        const { issueId, userId, phoneNumber } = dto;

        if (!issueId || !userId) {
            throw new ApiError(HttpStatusCode.BAD_REQUEST, "Issue and user identifiers are required");
        }

        const normalizedPhone = normalizePhoneNumber(phoneNumber || "");
        if (!/^[0-9]{10}$/.test(normalizedPhone)) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                "Please provide a valid 10-digit mobile phone number"
            );
        }

        try {
            if (this._privateAccessPolicy) {
                const targetIssue = await this._issueRepo.findById(issueId);
                if (targetIssue) {
                    await this._privateAccessPolicy.assertCanRegisterForActivity(targetIssue, userId);
                }
            }

            const serverNow = new Date();
            const result = await this._registrationRepo.registerParticipantAtomic(
                issueId,
                userId,
                normalizedPhone,
                serverNow
            );

            let requiresCommunityChat = result.requiresCommunityChat;
            if (requiresCommunityChat === undefined) {
                const issue = await this._issueRepo.findById(issueId);
                requiresCommunityChat = false;
                if (issue?.selectedProposalId) {
                    const proposal = await this._proposalRepo.findById(issue.selectedProposalId);
                    requiresCommunityChat = Boolean(proposal?.ngoDetails?.requiresCommunityChat);
                }
            }

            const isRegistrationOpen =
                result.remainingSlots > 0 &&
                (result.issueStatus === undefined ||
                    isCommunityActivityRegistrationStatusOpen(
                        result.issueStatus,
                        result.fundingType
                    ));

            return {
                isRegistered: true,
                currentParticipants: result.participantCount,
                maxCapacity: result.maxCapacity,
                remainingSlots: result.remainingSlots,
                isRegistrationOpen,
                requiresCommunityChat,
                registrationId: result.registration.id || "",
                registeredAt: result.registration.registeredAt.toISOString(),
            };
        } catch (error: unknown) {
            if (error instanceof CommunityActivityRegistrationError) {
                switch (error.reason) {
                    case "INVALID_ID":
                        throw new ApiError(HttpStatusCode.BAD_REQUEST, error.message);
                    case "ISSUE_NOT_FOUND":
                        throw new ApiError(HttpStatusCode.NOT_FOUND, AppMessages.ERROR.ISSUE_NOT_FOUND);
                    case "NOT_COMMUNITY_ISSUE":
                        throw new ApiError(HttpStatusCode.BAD_REQUEST, "This civic issue is not an open community activity");
                    case "REGISTRATION_CLOSED":
                        throw new ApiError(HttpStatusCode.BAD_REQUEST, "Community activity registration is currently closed");
                    case "PROPOSAL_NOT_FOUND":
                    case "INVALID_PARTICIPATION_MODE":
                    case "INVALID_CAPACITY":
                        throw new ApiError(HttpStatusCode.BAD_REQUEST, error.message);
                    case "USER_NOT_FOUND":
                        throw new ApiError(HttpStatusCode.NOT_FOUND, AppMessages.ERROR.USER_NOT_FOUND);
                    case "USER_NOT_ELIGIBLE":
                        throw new ApiError(HttpStatusCode.FORBIDDEN, error.message);
                    case "ALREADY_REGISTERED":
                        throw new ApiError(HttpStatusCode.CONFLICT, "You are already registered for this community activity");
                    case "CAPACITY_FULL":
                        throw new ApiError(HttpStatusCode.BAD_REQUEST, "Community activity participant capacity has been reached");
                    case "CONCURRENT_CONFLICT":
                        throw new ApiError(HttpStatusCode.CONFLICT, "Registration conflict. Please try again.");
                    default:
                        throw new ApiError(HttpStatusCode.INTERNAL_SERVER_ERROR, error.message);
                }
            }

            throw error;
        }
    }
}
