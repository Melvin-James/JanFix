import { Types } from "mongoose";
import { HttpStatusCode } from "../../../shared/enums/HttpStatusCode.ts";
import ApiError from "../../../shared/utils/apiError.ts";
import { IssueStatus } from "../../../domain/enums/IssueStatus.ts";
import { ProposalFundingType } from "../../../domain/enums/ProposalFundingType.ts";
import { ProposalStatus } from "../../../domain/enums/ProposalStatus.ts";
import { NotificationType } from "../../../domain/enums/NotificationType.ts";
import type { IIssueRepository } from "../../../domain/interface/IIssueRepository.ts";
import type { IProposalRepository } from "../../../domain/interface/IProposalRepository.ts";
import type { INotificationRepository } from "../../../domain/interface/INotificationRepository.ts";
import type { INotificationRealtimePublisher } from "../../../domain/interface/INotificationRealtimePublisher.ts";
import type { IUserRepository } from "../../../domain/interface/IUserRepository.ts";
import { UserRepository } from "../../../infrastructure/repositories/UserRepository.ts";
import { SocketNotificationPublisher } from "../../../infrastructure/socket/SocketNotificationPublisher.ts";
import { IssueModel } from "../../../infrastructure/models/IssueModel.ts";
import { IssueMapper } from "../../../infrastructure/mappers/IssueMapper.ts";
import { IssueAppMapper } from "../../mappers/IssueAppMapper.ts";
import {
    formatUtcDateOnly,
    getTodayUtcMidnight,
    parseDateOnlyToUtcMidnight,
} from "../../../shared/utils/dateOnly.ts";
import logger from "../../../shared/utils/logger.ts";

export class SubmitExpectedStartDateUseCase {
    constructor(
        private readonly _issueRepository: IIssueRepository,
        private readonly _proposalRepository: IProposalRepository,
        private readonly _notificationRepository?: INotificationRepository,
        private readonly _userRepository: IUserRepository = new UserRepository(),
        private readonly _realtimePublisher: INotificationRealtimePublisher = new SocketNotificationPublisher()
    ) {}

    async execute(issueId: string, providerUserId: string, expectedStartDateInput: Date | string) {
        if (!Types.ObjectId.isValid(issueId)) {
            throw new ApiError(HttpStatusCode.BAD_REQUEST, "Invalid issue ID.");
        }

        const expectedStartDate = parseDateOnlyToUtcMidnight(expectedStartDateInput);
        const todayStart = getTodayUtcMidnight();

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
        if (
            !selectedProposal ||
            selectedProposal.status !== ProposalStatus.SELECTED ||
            selectedProposal.providerId !== providerUserId
        ) {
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

        if (issue.fundingSnapshot?.fundingType !== ProposalFundingType.COMMUNITY_FUNDING) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                "Expected start date submission is only applicable to community-funded projects."
            );
        }

        const now = new Date();
        const updatedDoc = await IssueModel.findOneAndUpdate(
            {
                _id: new Types.ObjectId(issueId),
                status: IssueStatus.GOAL_REACHED,
                selectedProposalId: new Types.ObjectId(issue.selectedProposalId),
                "fundingSnapshot.fundingType": ProposalFundingType.COMMUNITY_FUNDING,
            },
            {
                $set: {
                    "executionDetails.expectedStartDate": expectedStartDate,
                    "executionDetails.expectedStartDateSubmittedAt": now,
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

        const previousDateKey = issue.executionDetails?.expectedStartDate
            ? formatUtcDateOnly(new Date(issue.executionDetails.expectedStartDate))
            : null;
        const newDateKey = formatUtcDateOnly(expectedStartDate);

        if (this._notificationRepository && previousDateKey !== newDateKey) {
            try {
                const [providerUser, adminIds] = await Promise.all([
                    this._userRepository.findById(providerUserId),
                    this._userRepository.findAdminIds(),
                ]);

                const providerName =
                    providerUser?.providerProfile?.identity?.providerName ||
                    providerUser?.fullName ||
                    "Service Provider";

                const eligibleAdminIds = adminIds.filter(
                    (adminId) => adminId !== issue.createdBy && adminId !== providerUserId
                );

                if (eligibleAdminIds.length > 0) {
                    const created = await this._notificationRepository.createMany(
                        eligibleAdminIds.map((adminId) => ({
                            recipientId: adminId,
                            type: NotificationType.EXPECTED_START_DATE_SUBMITTED,
                            title: "Project Ready for Operational Support Release",
                            message: `${providerName} has submitted the expected work-start date (${newDateKey}) for "${issue.title}". This project is ready for operational support release.`,
                            issueId: issue.id!,
                            proposalId: selectedProposal.id,
                            metadata: { expectedStartDate: newDateKey },
                            isRead: false,
                        }))
                    );
                    this._realtimePublisher.publishMany(created);
                }
            } catch (err) {
                logger.warn(
                    { issueId: issue.id, err: (err as Error)?.message },
                    "Fail-safe admin notification failed after expected start date persistence."
                );
            }
        }

        const updatedEntity = IssueMapper.toEntity(updatedDoc);
        return IssueAppMapper.toResponse(updatedEntity);
    }
}
