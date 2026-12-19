import type { Issue } from "../entities/Issue.ts";
import type { Proposal } from "../entities/Proposal.ts";
import { ExecutionStatus } from "../enums/ExecutionStatus.ts";
import { IssueStatus } from "../enums/IssueStatus.ts";
import { ProposalFundingType } from "../enums/ProposalFundingType.ts";
import { ProposalStatus } from "../enums/ProposalStatus.ts";
import { NgoParticipationMode } from "../enums/NgoParticipationMode.ts";
import type { CommunityActivityRegistrationFailureReason } from "../interface/ICommunityActivityRegistrationRepository.ts";

/**
 * Authoritative pre-PLANNED statuses during which a community-funded open community activity
 * accepts new participant registrations.
 * Once a community-funded activity transitions to PLANNED, registration closes.
 */
export const COMMUNITY_ACTIVITY_REGISTRATION_ELIGIBLE_STATUSES: readonly IssueStatus[] = [
    IssueStatus.FUNDRAISING,
    IssueStatus.GOAL_REACHED,
] as const;

export function resolveIssueFundingType(params: {
    issue?: Pick<Issue, "fundingSnapshot"> | null | undefined;
    proposal?: Pick<Proposal, "fundingType" | "ngoDetails"> | null | undefined;
}): ProposalFundingType | undefined {
    const snapshotType = params.issue?.fundingSnapshot?.fundingType;
    if (snapshotType) {
        return snapshotType;
    }
    if (params.proposal?.fundingType) {
        return params.proposal.fundingType;
    }
    if (params.proposal?.ngoDetails) {
        return params.proposal.ngoDetails.requiresFunding
            ? ProposalFundingType.COMMUNITY_FUNDING
            : ProposalFundingType.NGO_OWN_FUNDING;
    }
    return undefined;
}

export function hasCommunityActivityWorkStarted(
    issue: Pick<Issue, "status" | "executionDetails">
): boolean {
    if (
        issue.status === IssueStatus.ONGOING ||
        issue.status === IssueStatus.COMPLETED ||
        issue.status === IssueStatus.RESOLVED
    ) {
        return true;
    }

    const exec = issue.executionDetails;
    if (!exec) {
        return false;
    }

    if (exec.actualStartedAt) {
        return true;
    }

    if (exec.executionStatus === ExecutionStatus.ONGOING) {
        return true;
    }

    if (exec.completionSubmittedAt || exec.completionStatus) {
        return true;
    }

    if (
        Array.isArray(exec.scheduleHistory) &&
        exec.scheduleHistory.some((entry) => entry.eventType === "WORK_STARTED")
    ) {
        return true;
    }

    return false;
}

export function isCommunityActivityRegistrationStatusOpen(
    status: unknown,
    fundingType?: ProposalFundingType,
    workStarted = false
): status is IssueStatus {
    if (typeof status !== "string") {
        return false;
    }

    if (fundingType === ProposalFundingType.NGO_OWN_FUNDING) {
        return status === IssueStatus.PLANNED && !workStarted;
    }

    return COMMUNITY_ACTIVITY_REGISTRATION_ELIGIBLE_STATUSES.includes(status as IssueStatus);
}

export type CommunityActivityEligibilityResult =
    | {
          eligible: true;
          expectedParticipants: number;
          fundingType?: ProposalFundingType;
      }
    | {
          eligible: false;
          reason: CommunityActivityRegistrationFailureReason;
          message: string;
      };

export function evaluateCommunityActivityRegistrationEligibility(params: {
    issue: Pick<
        Issue,
        | "id"
        | "isCommunityIssue"
        | "status"
        | "selectedProposalId"
        | "permissionReview"
        | "fundingSnapshot"
        | "executionDetails"
    >;
    proposal?: Pick<Proposal, "id" | "issueId" | "status" | "fundingType" | "ngoDetails"> | null;
}): CommunityActivityEligibilityResult {
    const { issue, proposal } = params;

    if (!issue.isCommunityIssue) {
        return {
            eligible: false,
            reason: "NOT_COMMUNITY_ISSUE",
            message: "This issue is not designated as an open community activity",
        };
    }

    const fundingType = resolveIssueFundingType({ issue, proposal });
    const workStarted = hasCommunityActivityWorkStarted(issue);

    if (fundingType === ProposalFundingType.NGO_OWN_FUNDING) {
        if (issue.status !== IssueStatus.PLANNED) {
            return {
                eligible: false,
                reason: "REGISTRATION_CLOSED",
                message: `Community activity registration is closed (current issue status: ${issue.status})`,
            };
        }

        if (issue.permissionReview?.status !== "APPROVED") {
            return {
                eligible: false,
                reason: "REGISTRATION_CLOSED",
                message: "Community activity registration is closed until authority permission is approved",
            };
        }

        if (workStarted) {
            return {
                eligible: false,
                reason: "REGISTRATION_CLOSED",
                message: "Community activity registration is closed because work execution has started",
            };
        }
    } else {
        if (!isCommunityActivityRegistrationStatusOpen(issue.status)) {
            return {
                eligible: false,
                reason: "REGISTRATION_CLOSED",
                message: `Community activity registration is closed (current issue status: ${issue.status})`,
            };
        }

        if (issue.permissionReview && issue.permissionReview.status !== "APPROVED") {
            return {
                eligible: false,
                reason: "REGISTRATION_CLOSED",
                message: "Community activity registration is closed until authority permission is approved",
            };
        }
    }

    if (!issue.selectedProposalId) {
        return {
            eligible: false,
            reason: "PROPOSAL_NOT_FOUND",
            message: "No selected proposal associated with this community activity",
        };
    }

    if (!proposal || proposal.status !== ProposalStatus.SELECTED) {
        return {
            eligible: false,
            reason: "PROPOSAL_NOT_FOUND",
            message: "The selected proposal is invalid or not in SELECTED status",
        };
    }

    if (issue.id && proposal.issueId !== issue.id) {
        return {
            eligible: false,
            reason: "PROPOSAL_NOT_FOUND",
            message: "The selected proposal does not belong to this issue",
        };
    }

    if (proposal.ngoDetails?.participationMode !== NgoParticipationMode.OPEN_COMMUNITY) {
        return {
            eligible: false,
            reason: "INVALID_PARTICIPATION_MODE",
            message: "This activity's selected proposal is not configured for OPEN_COMMUNITY participation",
        };
    }

    const expectedParticipants = proposal.ngoDetails?.expectedParticipants;
    if (!expectedParticipants || expectedParticipants <= 0) {
        return {
            eligible: false,
            reason: "INVALID_CAPACITY",
            message: "Selected proposal does not specify a valid expected participant capacity",
        };
    }

    return fundingType !== undefined
        ? {
              eligible: true,
              expectedParticipants,
              fundingType,
          }
        : {
              eligible: true,
              expectedParticipants,
          };
}
