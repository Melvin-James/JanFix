import mongoose, { Types } from "mongoose";
import { HttpStatusCode } from "../../../shared/enums/HttpStatusCode.ts";
import ApiError from "../../../shared/utils/apiError.ts";
import { IssueStatus } from "../../../domain/enums/IssueStatus.ts";
import { ExecutionStatus } from "../../../domain/enums/ExecutionStatus.ts";
import { ProposalStatus } from "../../../domain/enums/ProposalStatus.ts";
import { NotificationType } from "../../../domain/enums/NotificationType.ts";
import type { IIssueRepository } from "../../../domain/interface/IIssueRepository.ts";
import type { IProposalRepository } from "../../../domain/interface/IProposalRepository.ts";
import type { INotificationRepository } from "../../../domain/interface/INotificationRepository.ts";
import type { IUserRepository } from "../../../domain/interface/IUserRepository.ts";
import { UserRepository } from "../../../infrastructure/repositories/UserRepository.ts";
import { IssueModel } from "../../../infrastructure/models/IssueModel.ts";
import { IssueMapper } from "../../../infrastructure/mappers/IssueMapper.ts";
import { IssueAppMapper } from "../../mappers/IssueAppMapper.ts";
import {
    NotificationOutboxService,
    type OutboxNotificationPayload,
} from "../../services/NotificationOutboxService.ts";
import { ResolveIssueNotificationRecipientsService } from "../../services/ResolveIssueNotificationRecipientsService.ts";
import {
    formatScheduleInKolkata,
    resolveScheduledStartAt,
} from "../../../shared/utils/workSchedule.ts";

export interface StartWorkExecutionInput {
    issueId: string;
    providerUserId: string;
    serverNow?: Date | undefined;
}

export class StartWorkExecutionUseCase {
    constructor(
        private readonly _issueRepository: IIssueRepository,
        private readonly _proposalRepository: IProposalRepository,
        private readonly _notificationRepository?: INotificationRepository,
        private readonly _userRepository: IUserRepository = new UserRepository()
    ) {}

    async execute(input: StartWorkExecutionInput) {
        const { issueId, providerUserId, serverNow = new Date() } = input;

        if (!Types.ObjectId.isValid(issueId)) {
            throw new ApiError(HttpStatusCode.BAD_REQUEST, "Invalid issue ID.");
        }
        if (!Types.ObjectId.isValid(providerUserId)) {
            throw new ApiError(HttpStatusCode.UNAUTHORIZED, "Invalid provider user ID.");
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
            selectedProposal.issueId !== issue.id ||
            selectedProposal.providerId !== providerUserId
        ) {
            throw new ApiError(
                HttpStatusCode.FORBIDDEN,
                "Only the selected service provider can mark work as started."
            );
        }

        if (issue.status !== IssueStatus.PLANNED) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                `Work can only be started when issue is PLANNED (current: ${issue.status}).`
            );
        }

        const execStatus = issue.executionDetails?.executionStatus;
        if (execStatus === ExecutionStatus.ONGOING || issue.executionDetails?.actualStartedAt) {
            throw new ApiError(
                HttpStatusCode.CONFLICT,
                "Work has already been marked as started for this issue."
            );
        }

        if (
            execStatus !== ExecutionStatus.UPCOMING &&
            execStatus !== ExecutionStatus.RESCHEDULED &&
            execStatus !== ExecutionStatus.DELAYED
        ) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                `Work cannot be started while execution status is ${execStatus ?? "unset"}.`
            );
        }

        const scheduledStart = resolveScheduledStartAt(issue, selectedProposal.executionRoadmap);
        if (!scheduledStart) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                "Cannot start work: no valid active scheduled start date/time exists."
            );
        }

        if (serverNow.getTime() < scheduledStart.getTime()) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                `Work cannot be marked as started before the scheduled start time (${formatScheduleInKolkata(scheduledStart)}).`
            );
        }

        const outboxService = this._notificationRepository
            ? new NotificationOutboxService(this._notificationRepository)
            : null;
        const recipientResolver = new ResolveIssueNotificationRecipientsService(this._userRepository);

        const outboxPayloads: OutboxNotificationPayload[] = [];
        if (this._notificationRepository) {
            const [adminIds, relevantUsers] = await Promise.all([
                recipientResolver.getAdminIds([providerUserId]),
                recipientResolver.getRelevantIssueUserIds({
                    issueId: issue.id,
                    createdBy: issue.createdBy,
                    visibility: issue.visibility,
                    isCommunityIssue: issue.isCommunityIssue,
                    excludeUserIds: [providerUserId],
                }),
            ]);

            const recipients = Array.from(new Set([...adminIds, ...relevantUsers]));
            for (const recipientId of recipients) {
                outboxPayloads.push({
                    dedupeKey: `WORK_STARTED:${issue.id}:${recipientId}`,
                    recipientId,
                    type: NotificationType.WORK_STARTED,
                    title: "Work Has Started",
                    message: `The service provider has started work on "${issue.title}" at ${formatScheduleInKolkata(serverNow)}.`,
                    issueId: issue.id,
                    proposalId: selectedProposal.id,
                    metadata: {
                        actualStartedAt: serverNow.toISOString(),
                    },
                });
            }
        }

        const session = await mongoose.startSession();
        let updatedDoc;
        let enqueuedDedupeKeys: string[] = [];

        try {
            session.startTransaction();

            updatedDoc = await IssueModel.findOneAndUpdate(
                {
                    _id: new Types.ObjectId(issueId),
                    status: IssueStatus.PLANNED,
                    "executionDetails.executionStatus": {
                        $in: [
                            ExecutionStatus.UPCOMING,
                            ExecutionStatus.RESCHEDULED,
                            ExecutionStatus.DELAYED,
                        ],
                    },
                    "executionDetails.actualStartedAt": { $exists: false },
                },
                {
                    $set: {
                        "executionDetails.executionStatus": ExecutionStatus.ONGOING,
                        "executionDetails.actualStartedAt": serverNow,
                        "executionDetails.actualStartedBy": new Types.ObjectId(providerUserId),
                    },
                    $push: {
                        "executionDetails.scheduleHistory": {
                            eventType: "WORK_STARTED",
                            scheduleVersion: issue.executionDetails?.activeSchedule?.version,
                            previousScheduledStartAt: scheduledStart,
                            occurredAt: serverNow,
                            actorId: new Types.ObjectId(providerUserId),
                            actorRole: "PROVIDER",
                            publicNote: `Work started on-site at ${formatScheduleInKolkata(serverNow)}.`,
                        },
                    },
                },
                { returnDocument: "after", session }
            ).populate("category", "name");

            if (!updatedDoc) {
                throw new ApiError(
                    HttpStatusCode.CONFLICT,
                    "Work start conflicted with a concurrent state change. Please refresh and try again."
                );
            }

            if (outboxService && outboxPayloads.length > 0) {
                enqueuedDedupeKeys = await outboxService.enqueueInTransaction(outboxPayloads, session);
            }

            await session.commitTransaction();
        } catch (err) {
            await session.abortTransaction();
            throw err;
        } finally {
            session.endSession();
        }

        if (outboxService && enqueuedDedupeKeys.length > 0) {
            await outboxService.deliverByDedupeKeys(enqueuedDedupeKeys);
        }

        return IssueAppMapper.toResponse(IssueMapper.toEntity(updatedDoc), {
            includePrivateExecutionData: true,
        });
    }
}
