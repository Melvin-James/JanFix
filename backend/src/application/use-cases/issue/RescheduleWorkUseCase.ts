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
import type { ExecutionRoadmapItem } from "../../../domain/entities/Proposal.ts";
import {
    deriveScheduleFromDateAndRoadmap,
    formatScheduleInKolkata,
} from "../../../shared/utils/workSchedule.ts";

export interface RescheduleWorkInput {
    issueId: string;
    providerUserId: string;
    scheduledDate: string; // "YYYY-MM-DD"
    executionRoadmap: ExecutionRoadmapItem[];
    serverNow?: Date | undefined;
}

export class RescheduleWorkUseCase {
    constructor(
        private readonly _issueRepository: IIssueRepository,
        private readonly _proposalRepository: IProposalRepository,
        private readonly _notificationRepository?: INotificationRepository,
        private readonly _userRepository: IUserRepository = new UserRepository()
    ) {}

    async execute(input: RescheduleWorkInput) {
        const {
            issueId,
            providerUserId,
            scheduledDate,
            executionRoadmap,
            serverNow = new Date(),
        } = input;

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
                "Only the selected service provider can submit a replacement schedule."
            );
        }

        if (issue.status !== IssueStatus.PLANNED) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                `Replacement schedule can only be submitted when issue is PLANNED (current: ${issue.status}).`
            );
        }

        if (issue.executionDetails?.executionStatus !== ExecutionStatus.POSTPONED) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                "Replacement schedule can only be submitted after a postponement request has been approved."
            );
        }

        const currentVersion = issue.executionDetails?.activeSchedule?.version ?? 1;
        const nextVersion = currentVersion + 1;
        const latestPostponementId =
            issue.executionDetails?.postponementHistory?.slice(-1)[0]?.requestId;

        const nextSchedule = deriveScheduleFromDateAndRoadmap({
            version: nextVersion,
            scheduledDate,
            executionRoadmap,
            source: "PROVIDER_RESCHEDULE",
            capturedAt: serverNow,
            capturedBy: providerUserId,
            proposalId: selectedProposal.id,
            postponementRequestId: latestPostponementId,
        });

        if (nextSchedule.scheduledStartAt.getTime() <= serverNow.getTime()) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                "The replacement start date and time must be strictly in the future."
            );
        }

        const previousStartAt = issue.executionDetails?.activeSchedule?.scheduledStartAt
            ? new Date(issue.executionDetails.activeSchedule.scheduledStartAt)
            : undefined;
        const formattedNewSchedule = formatScheduleInKolkata(nextSchedule.scheduledStartAt);
        const formattedCompletion = formatScheduleInKolkata(nextSchedule.scheduledCompletionAt);
        const scheduleVersionKey = `v${nextVersion}-${nextSchedule.scheduledStartAt.getTime()}-${serverNow.getTime()}`;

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
                    dedupeKey: `WORK_RESCHEDULED:${issue.id}:${scheduleVersionKey}:${recipientId}`,
                    recipientId,
                    type: NotificationType.WORK_RESCHEDULED,
                    title: "Work Rescheduled",
                    message: `A new work roadmap has been confirmed for "${issue.title}": ${formattedNewSchedule} to ${formattedCompletion}.`,
                    issueId: issue.id,
                    proposalId: selectedProposal.id,
                    metadata: {
                        scheduleVersion: nextSchedule.version,
                        scheduledStartAt: nextSchedule.scheduledStartAt.toISOString(),
                        scheduledCompletionAt: nextSchedule.scheduledCompletionAt.toISOString(),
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
                    "executionDetails.executionStatus": ExecutionStatus.POSTPONED,
                    "executionDetails.actualStartedAt": { $exists: false },
                },
                {
                    $set: {
                        "executionDetails.executionStatus": ExecutionStatus.RESCHEDULED,
                        "executionDetails.activeSchedule": {
                            version: nextSchedule.version,
                            scheduledStartAt: nextSchedule.scheduledStartAt,
                            scheduledCompletionAt: nextSchedule.scheduledCompletionAt,
                            scheduledDate: nextSchedule.scheduledDate,
                            dateKey: nextSchedule.dateKey,
                            timeOfDay: nextSchedule.timeOfDay,
                            completionTimeOfDay: nextSchedule.completionTimeOfDay,
                            timezone: nextSchedule.timezone,
                            executionRoadmap: nextSchedule.executionRoadmap,
                            source: nextSchedule.source,
                            setAt: nextSchedule.setAt,
                            setBy: new Types.ObjectId(providerUserId),
                            proposalId: new Types.ObjectId(selectedProposal.id),
                            ...(nextSchedule.postponementRequestId
                                ? { postponementRequestId: nextSchedule.postponementRequestId }
                                : {}),
                        },
                    },
                    $unset: {
                        "executionDetails.delayedDetectedAt": 1,
                    },
                    $push: {
                        "executionDetails.scheduleHistory": {
                            eventType: "RESCHEDULED",
                            scheduleVersion: nextSchedule.version,
                            previousScheduledStartAt: previousStartAt,
                            newScheduledStartAt: nextSchedule.scheduledStartAt,
                            newScheduledCompletionAt: nextSchedule.scheduledCompletionAt,
                            executionRoadmap: nextSchedule.executionRoadmap,
                            occurredAt: serverNow,
                            actorId: new Types.ObjectId(providerUserId),
                            actorRole: "PROVIDER",
                            publicNote: `Work rescheduled (v${nextSchedule.version}) from ${formattedNewSchedule} to ${formattedCompletion}.`,
                        },
                    },
                },
                { returnDocument: "after", session }
            ).populate("category", "name");

            if (!updatedDoc) {
                throw new ApiError(
                    HttpStatusCode.CONFLICT,
                    "Schedule submission conflicted with a concurrent update. Please refresh and try again."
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
