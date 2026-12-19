import { Types } from "mongoose";
import { HttpStatusCode } from "../../../shared/enums/HttpStatusCode.ts";
import ApiError from "../../../shared/utils/apiError.ts";
import { ExecutionStatus } from "../../../domain/enums/ExecutionStatus.ts";
import { IssueStatus } from "../../../domain/enums/IssueStatus.ts";
import { ProposalFundingType } from "../../../domain/enums/ProposalFundingType.ts";
import { ProposalStatus } from "../../../domain/enums/ProposalStatus.ts";
import { NotificationType } from "../../../domain/enums/NotificationType.ts";
import type { WorkScheduleSnapshot } from "../../../domain/entities/Issue.ts";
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
import { ResolveIssueNotificationRecipientsService } from "../../services/ResolveIssueNotificationRecipientsService.ts";
import {
    formatUtcDateOnly,
    getTodayUtcMidnight,
    parseDateOnlyToUtcMidnight,
} from "../../../shared/utils/dateOnly.ts";
import {
    deriveProposalSchedule,
    formatScheduleInKolkata,
    hasValidActiveSchedule,
} from "../../../shared/utils/workSchedule.ts";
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

        const fundingType =
            issue.fundingSnapshot?.fundingType ?? selectedProposal.fundingType;
        const now = new Date();
        let updatedDoc;
        let ngoScheduleActivated: WorkScheduleSnapshot | null = null;

        if (fundingType === ProposalFundingType.COMMUNITY_FUNDING) {
            if (issue.status !== IssueStatus.GOAL_REACHED) {
                throw new ApiError(
                    HttpStatusCode.BAD_REQUEST,
                    `Expected start date can only be submitted when issue is in GOAL_REACHED status (current: ${issue.status}).`
                );
            }

            updatedDoc = await IssueModel.findOneAndUpdate(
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
        } else if (fundingType === ProposalFundingType.NGO_OWN_FUNDING) {
            if (issue.status !== IssueStatus.PLANNED) {
                throw new ApiError(
                    HttpStatusCode.BAD_REQUEST,
                    issue.status === IssueStatus.GOAL_REACHED
                        ? "Expected start date submission in GOAL_REACHED is only applicable to community-funded projects."
                        : `Expected start date for NGO own-funded projects can only be submitted when issue is in PLANNED status (current: ${issue.status}).`
                );
            }

            if (issue.permissionReview?.status !== "APPROVED") {
                throw new ApiError(
                    HttpStatusCode.BAD_REQUEST,
                    "Authority permission must be approved before setting the expected start date."
                );
            }

            const execStatus = issue.executionDetails?.executionStatus;
            if (
                hasValidActiveSchedule(issue.executionDetails) ||
                issue.executionDetails?.actualStartedAt ||
                issue.executionDetails?.completionSubmittedAt ||
                issue.executionDetails?.completionStatus ||
                (execStatus !== undefined && execStatus !== ExecutionStatus.UPCOMING)
            ) {
                throw new ApiError(
                    HttpStatusCode.BAD_REQUEST,
                    "Work schedule has already been activated for this activity. Use postponement and rescheduling to update the schedule."
                );
            }

            const initialSchedule = deriveProposalSchedule({
                expectedStartDate,
                executionRoadmap: selectedProposal.executionRoadmap,
                proposalId: selectedProposal.id || issue.selectedProposalId,
                capturedAt: now,
                capturedBy: providerUserId,
            });
            ngoScheduleActivated = initialSchedule;
            const formattedSchedule = formatScheduleInKolkata(initialSchedule.scheduledStartAt);

            const scheduleSubdoc = {
                version: initialSchedule.version,
                scheduledStartAt: initialSchedule.scheduledStartAt,
                scheduledCompletionAt: initialSchedule.scheduledCompletionAt,
                scheduledDate: initialSchedule.scheduledDate,
                dateKey: initialSchedule.dateKey,
                timeOfDay: initialSchedule.timeOfDay,
                completionTimeOfDay: initialSchedule.completionTimeOfDay,
                timezone: initialSchedule.timezone,
                executionRoadmap: initialSchedule.executionRoadmap,
                source: initialSchedule.source,
                setAt: initialSchedule.setAt,
                setBy: new Types.ObjectId(providerUserId),
                proposalId: new Types.ObjectId(issue.selectedProposalId),
            };

            updatedDoc = await IssueModel.findOneAndUpdate(
                {
                    _id: new Types.ObjectId(issueId),
                    status: IssueStatus.PLANNED,
                    selectedProposalId: new Types.ObjectId(issue.selectedProposalId),
                    "fundingSnapshot.fundingType": ProposalFundingType.NGO_OWN_FUNDING,
                    "permissionReview.status": "APPROVED",
                    $and: [
                        {
                            $or: [
                                { "executionDetails.activeSchedule.scheduledStartAt": { $exists: false } },
                                { "executionDetails.activeSchedule.scheduledStartAt": null },
                            ],
                        },
                        {
                            $or: [
                                { "executionDetails.actualStartedAt": { $exists: false } },
                                { "executionDetails.actualStartedAt": null },
                            ],
                        },
                        {
                            $or: [
                                { "executionDetails.executionStatus": { $exists: false } },
                                { "executionDetails.executionStatus": null },
                                { "executionDetails.executionStatus": ExecutionStatus.UPCOMING },
                            ],
                        },
                        {
                            $or: [
                                { "executionDetails.completionSubmittedAt": { $exists: false } },
                                { "executionDetails.completionSubmittedAt": null },
                            ],
                        },
                    ],
                },
                {
                    $set: {
                        "executionDetails.expectedStartDate": expectedStartDate,
                        "executionDetails.expectedStartDateSubmittedAt": now,
                        "executionDetails.plannedAt":
                            issue.executionDetails?.plannedAt ?? issue.permissionApprovedAt ?? now,
                        "executionDetails.executionStatus": ExecutionStatus.UPCOMING,
                        "executionDetails.originalSchedule": scheduleSubdoc,
                        "executionDetails.activeSchedule": scheduleSubdoc,
                    },
                    $push: {
                        "executionDetails.scheduleHistory": {
                            eventType: "INITIAL_RELEASE",
                            scheduleVersion: initialSchedule.version,
                            newScheduledStartAt: initialSchedule.scheduledStartAt,
                            newScheduledCompletionAt: initialSchedule.scheduledCompletionAt,
                            executionRoadmap: initialSchedule.executionRoadmap,
                            occurredAt: now,
                            actorId: new Types.ObjectId(providerUserId),
                            actorRole: "PROVIDER",
                            publicNote: `Initial schedule set for NGO own-funded activity (${formattedSchedule}).`,
                        },
                    },
                },
                { returnDocument: "after" }
            ).populate("category");
        } else {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                "Expected start date submission is only applicable to community-funded or NGO own-funded projects."
            );
        }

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

                const notifications = [];

                if (eligibleAdminIds.length > 0) {
                    const isNgoOwnSchedule = Boolean(ngoScheduleActivated);
                    const formattedSchedule = ngoScheduleActivated
                        ? formatScheduleInKolkata(ngoScheduleActivated.scheduledStartAt)
                        : newDateKey;
                    for (const adminId of eligibleAdminIds) {
                        notifications.push({
                            recipientId: adminId,
                            type: NotificationType.EXPECTED_START_DATE_SUBMITTED,
                            title: isNgoOwnSchedule
                                ? "NGO Activity Work Schedule Activated"
                                : "Project Ready for Operational Support Release",
                            message: isNgoOwnSchedule
                                ? `${providerName} has scheduled work for "${issue.title}" (${formattedSchedule}).`
                                : `${providerName} has submitted the expected work-start date (${newDateKey}) for "${issue.title}". This project is ready for operational support release.`,
                            issueId: issue.id!,
                            proposalId: selectedProposal.id,
                            metadata: {
                                expectedStartDate: newDateKey,
                                ...(ngoScheduleActivated
                                    ? {
                                        scheduledStartAt: ngoScheduleActivated.scheduledStartAt.toISOString(),
                                    }
                                    : {}),
                            },
                            isRead: false,
                        });
                    }
                }

                if (ngoScheduleActivated) {
                    const recipientResolver = new ResolveIssueNotificationRecipientsService(
                        this._userRepository
                    );
                    const relevantUserIds = await recipientResolver.getRelevantIssueUserIds({
                        issueId: issue.id!,
                        createdBy: issue.createdBy,
                        visibility: issue.visibility,
                        isCommunityIssue: issue.isCommunityIssue,
                        excludeUserIds: [providerUserId],
                    });
                    const formattedSchedule = formatScheduleInKolkata(
                        ngoScheduleActivated.scheduledStartAt
                    );
                    for (const userId of relevantUserIds) {
                        notifications.push({
                            recipientId: userId,
                            type: NotificationType.EXPECTED_START_DATE_SUBMITTED,
                            title: "Project Work Scheduled",
                            message: `Work for "${issue.title}" is scheduled to begin on ${formattedSchedule}.`,
                            issueId: issue.id!,
                            proposalId: selectedProposal.id,
                            metadata: {
                                expectedStartDate: newDateKey,
                                scheduledStartAt: ngoScheduleActivated.scheduledStartAt.toISOString(),
                            },
                            isRead: false,
                        });
                    }
                }

                if (notifications.length > 0) {
                    const created = await this._notificationRepository.createMany(notifications);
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
        return IssueAppMapper.toResponse(updatedEntity, {
            includePrivateExecutionData: Boolean(ngoScheduleActivated),
        });
    }
}
