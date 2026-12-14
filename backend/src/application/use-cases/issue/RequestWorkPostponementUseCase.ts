import mongoose, { Types } from "mongoose";
import { v4 as uuid } from "uuid";
import { HttpStatusCode } from "../../../shared/enums/HttpStatusCode.ts";
import ApiError from "../../../shared/utils/apiError.ts";
import { IssueStatus } from "../../../domain/enums/IssueStatus.ts";
import { ExecutionStatus } from "../../../domain/enums/ExecutionStatus.ts";
import { ProposalStatus } from "../../../domain/enums/ProposalStatus.ts";
import { NotificationType } from "../../../domain/enums/NotificationType.ts";
import type { UploadedFile } from "../../../domain/entities/UploadedFile.ts";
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
    WORK_POSTPONEMENT_WINDOW_MS,
    formatScheduleInKolkata,
} from "../../../shared/utils/workSchedule.ts";

export interface RequestWorkPostponementInput {
    issueId: string;
    providerUserId: string;
    reason: string;
    proofDocument: UploadedFile;
    referencedScheduledStartAt?: string | undefined;
    serverNow?: Date | undefined;
}

export class RequestWorkPostponementUseCase {
    constructor(
        private readonly _issueRepository: IIssueRepository,
        private readonly _proposalRepository: IProposalRepository,
        private readonly _notificationRepository?: INotificationRepository,
        private readonly _userRepository: IUserRepository = new UserRepository()
    ) {}

    async execute(input: RequestWorkPostponementInput) {
        const {
            issueId,
            providerUserId,
            reason,
            proofDocument,
            referencedScheduledStartAt,
            serverNow = new Date(),
        } = input;

        if (!Types.ObjectId.isValid(issueId)) {
            throw new ApiError(HttpStatusCode.BAD_REQUEST, "Invalid issue ID.");
        }
        if (!Types.ObjectId.isValid(providerUserId)) {
            throw new ApiError(HttpStatusCode.UNAUTHORIZED, "Invalid provider user ID.");
        }

        const trimmedReason = reason?.trim() || "";
        if (!trimmedReason || trimmedReason.length < 10) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                "A postponement reason of at least 10 characters is required."
            );
        }

        if (!proofDocument?.key || !proofDocument?.url) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                "A supporting proof document is required."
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
            selectedProposal.issueId !== issue.id ||
            selectedProposal.providerId !== providerUserId
        ) {
            throw new ApiError(
                HttpStatusCode.FORBIDDEN,
                "Only the selected service provider can request a work postponement."
            );
        }

        if (issue.status !== IssueStatus.PLANNED) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                `Postponement can only be requested when the issue is PLANNED (current: ${issue.status}).`
            );
        }

        const currentExecutionStatus = issue.executionDetails?.executionStatus;
        if (issue.executionDetails?.activePostponementRequest?.status === "PENDING") {
            throw new ApiError(
                HttpStatusCode.CONFLICT,
                "A postponement request is already pending admin review for this issue."
            );
        }

        if (
            currentExecutionStatus !== ExecutionStatus.UPCOMING &&
            currentExecutionStatus !== ExecutionStatus.RESCHEDULED
        ) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                `Postponement is not permitted when work status is ${currentExecutionStatus ?? "unset"}.`
            );
        }

        const activeSchedule = issue.executionDetails?.activeSchedule;
        if (!activeSchedule?.scheduledStartAt) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                "Cannot request postponement because this issue does not have an active scheduled start time."
            );
        }

        const scheduledStart = new Date(activeSchedule.scheduledStartAt);
        if (Number.isNaN(scheduledStart.getTime())) {
            throw new ApiError(HttpStatusCode.BAD_REQUEST, "Active scheduled start time is invalid.");
        }

        if (referencedScheduledStartAt) {
            const refDate = new Date(referencedScheduledStartAt);
            if (
                Number.isNaN(refDate.getTime()) ||
                refDate.getTime() !== scheduledStart.getTime()
            ) {
                throw new ApiError(
                    HttpStatusCode.CONFLICT,
                    "The active schedule has changed since you loaded this page. Please refresh and try again."
                );
            }
        }

        const windowOpensAtMs = scheduledStart.getTime() - WORK_POSTPONEMENT_WINDOW_MS;
        const nowMs = serverNow.getTime();

        if (nowMs < windowOpensAtMs) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                `Postponement requests become available 24 hours before the scheduled start (${formatScheduleInKolkata(new Date(windowOpensAtMs))}).`
            );
        }

        if (nowMs >= scheduledStart.getTime()) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                "The postponement request window closed at the scheduled start time."
            );
        }

        const requestId = uuid();
        const outboxService = this._notificationRepository
            ? new NotificationOutboxService(this._notificationRepository)
            : null;
        const recipientResolver = new ResolveIssueNotificationRecipientsService(this._userRepository);
        const adminIds = this._notificationRepository
            ? await recipientResolver.getAdminIds([providerUserId])
            : [];

        const outboxPayloads: OutboxNotificationPayload[] = adminIds.map((adminId) => ({
            dedupeKey: `WORK_POSTPONEMENT_REQUESTED:${issue.id}:${requestId}:${adminId}`,
            recipientId: adminId,
            type: NotificationType.WORK_POSTPONEMENT_REQUESTED,
            title: "Work Postponement Request Submitted",
            message: `The assigned provider requested to postpone "${issue.title}" (scheduled for ${formatScheduleInKolkata(scheduledStart)}). Review required.`,
            issueId: issue.id!,
            proposalId: selectedProposal.id,
            metadata: {
                requestId,
                scheduledStartAt: scheduledStart.toISOString(),
            },
        }));

        const session = await mongoose.startSession();
        let updatedDoc;
        let enqueuedDedupeKeys: string[] = [];

        try {
            session.startTransaction();

            updatedDoc = await IssueModel.findOneAndUpdate(
                {
                    _id: new Types.ObjectId(issueId),
                    status: IssueStatus.PLANNED,
                    "executionDetails.executionStatus": currentExecutionStatus,
                    "executionDetails.activeSchedule.scheduledStartAt": scheduledStart,
                    "executionDetails.actualStartedAt": { $exists: false },
                    "executionDetails.activePostponementRequest.status": { $ne: "PENDING" },
                },
                {
                    $set: {
                        "executionDetails.executionStatus": ExecutionStatus.POSTPONEMENT_REQUESTED,
                        "executionDetails.activePostponementRequest": {
                            requestId,
                            requestedBy: new Types.ObjectId(providerUserId),
                            requestedAt: serverNow,
                            referencedScheduleStartAt: scheduledStart,
                            reason: trimmedReason,
                            proofDocument,
                            previousExecutionStatus: currentExecutionStatus,
                            status: "PENDING",
                        },
                    },
                    $push: {
                        "executionDetails.scheduleHistory": {
                            eventType: "POSTPONEMENT_REQUESTED",
                            previousScheduledStartAt: scheduledStart,
                            occurredAt: serverNow,
                            actorId: new Types.ObjectId(providerUserId),
                            actorRole: "PROVIDER",
                            publicNote: "Service provider submitted a postponement request for admin review.",
                        },
                    },
                },
                { returnDocument: "after", session }
            ).populate("category", "name");

            if (!updatedDoc) {
                throw new ApiError(
                    HttpStatusCode.CONFLICT,
                    "Work execution state changed concurrently. Please refresh and try again."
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
