import { Types } from "mongoose";
import { HttpStatusCode } from "../../../shared/enums/HttpStatusCode.ts";
import ApiError from "../../../shared/utils/apiError.ts";
import { IssueStatus } from "../../../domain/enums/IssueStatus.ts";
import { ProposalFundingType } from "../../../domain/enums/ProposalFundingType.ts";
import { NotificationType } from "../../../domain/enums/NotificationType.ts";
import type { IIssueRepository } from "../../../domain/interface/IIssueRepository.ts";
import type { IProposalRepository } from "../../../domain/interface/IProposalRepository.ts";
import type { INotificationRepository } from "../../../domain/interface/INotificationRepository.ts";
import { IssueModel } from "../../../infrastructure/models/IssueModel.ts";
import { IssueMapper } from "../../../infrastructure/mappers/IssueMapper.ts";

export class SubmitExpectedStartDateUseCase {
    constructor(
        private readonly _issueRepository: IIssueRepository,
        private readonly _proposalRepository: IProposalRepository,
        private readonly _notificationRepository?: INotificationRepository
    ) {}

    async execute(issueId: string, providerUserId: string, expectedStartDate: Date) {
        if (!Types.ObjectId.isValid(issueId)) {
            throw new ApiError(HttpStatusCode.BAD_REQUEST, "Invalid issue ID.");
        }

        if (!(expectedStartDate instanceof Date) || Number.isNaN(expectedStartDate.getTime())) {
            throw new ApiError(HttpStatusCode.BAD_REQUEST, "Invalid expected start date.");
        }

        const todayStart = new Date();
        todayStart.setUTCHours(0, 0, 0, 0);
        if (expectedStartDate.getTime() < todayStart.getTime()) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                "Expected start date cannot be in the past."
            );
        }

        const issue = await this._issueRepository.findById(issueId);
        if (!issue || !issue.id) {
            throw new ApiError(HttpStatusCode.NOT_FOUND, "Issue not found.");
        }

        if (!issue.selectedProposalId) {
            throw new ApiError(HttpStatusCode.BAD_REQUEST, "No proposal selected for this issue.");
        }

        const selectedProposal = await this._proposalRepository.findById(issue.selectedProposalId);
        if (!selectedProposal || selectedProposal.providerId !== providerUserId) {
            throw new ApiError(
                HttpStatusCode.FORBIDDEN,
                "Only the selected service provider can submit the expected start date."
            );
        }

        if (issue.status !== IssueStatus.GOAL_REACHED) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                `Expected start date can only be submitted when issue is in GOAL_REACHED status (current: ${issue.status}).`
            );
        }

        if (
            issue.fundingSnapshot?.fundingType === ProposalFundingType.COMMUNITY_FUNDING &&
            !issue.fundingSnapshot.operationalSupportReleasedAt
        ) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                "Operational support must be released by admin before submitting an expected start date."
            );
        }

        const now = new Date();
        const updatedDoc = await IssueModel.findOneAndUpdate(
            {
                _id: new Types.ObjectId(issueId),
                status: IssueStatus.GOAL_REACHED,
            },
            {
                $set: {
                    status: IssueStatus.PLANNED,
                    "executionDetails.expectedStartDate": expectedStartDate,
                    "executionDetails.plannedAt": now,
                },
            },
            { returnDocument: "after" }
        ).populate("category");

        if (!updatedDoc) {
            throw new ApiError(
                HttpStatusCode.CONFLICT,
                "Issue status changed concurrently. Please refresh and try again."
            );
        }

        if (this._notificationRepository && issue.createdBy) {
            try {
                await this._notificationRepository.create({
                    recipientId: issue.createdBy,
                    type: NotificationType.EXPECTED_START_DATE_SUBMITTED,
                    title: "Work Start Date Scheduled",
                    message: `The selected provider has scheduled work on "${issue.title}" to begin on ${expectedStartDate.toISOString().split("T")[0]}.`,
                    issueId: issue.id,
                    proposalId: selectedProposal.id,
                    isRead: false,
                });
            } catch {
                // Fail-safe notification
            }
        }

        return IssueMapper.toEntity(updatedDoc);
    }
}
