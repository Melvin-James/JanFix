import type { CommunityActivityRegistration } from "../entities/CommunityActivityRegistration.ts";
import type { IssueStatus } from "../enums/IssueStatus.ts";
import type { ProposalFundingType } from "../enums/ProposalFundingType.ts";

export type CommunityActivityRegistrationFailureReason =
    | "INVALID_ID"
    | "ISSUE_NOT_FOUND"
    | "NOT_COMMUNITY_ISSUE"
    | "REGISTRATION_CLOSED"
    | "PROPOSAL_NOT_FOUND"
    | "INVALID_PARTICIPATION_MODE"
    | "INVALID_CAPACITY"
    | "USER_NOT_FOUND"
    | "USER_NOT_ELIGIBLE"
    | "ALREADY_REGISTERED"
    | "CAPACITY_FULL"
    | "CONCURRENT_CONFLICT";

export class CommunityActivityRegistrationError extends Error {
    constructor(
        public readonly reason: CommunityActivityRegistrationFailureReason,
        message: string
    ) {
        super(message);
        this.name = "CommunityActivityRegistrationError";
    }
}

export interface RegistrationExecutionResult {
    registration: CommunityActivityRegistration;
    participantCount: number;
    maxCapacity: number;
    remainingSlots: number;
    requiresCommunityChat?: boolean;
    issueStatus?: IssueStatus;
    fundingType?: ProposalFundingType;
}

export interface ICommunityActivityRegistrationRepository {
    registerParticipantAtomic(
        issueId: string,
        userId: string,
        normalizedPhoneNumber: string,
        serverNow: Date
    ): Promise<RegistrationExecutionResult>;

    isUserRegistered(issueId: string, userId: string): Promise<boolean>;

    getRegistrationCount(issueId: string): Promise<number>;

    findByIssueAndUser(
        issueId: string,
        userId: string
    ): Promise<CommunityActivityRegistration | null>;
}
