import mongoose, { Types } from "mongoose";
import { HttpStatusCode } from "../../../shared/enums/HttpStatusCode.ts";
import ApiError from "../../../shared/utils/apiError.ts";
import { IssueStatus } from "../../../domain/enums/IssueStatus.ts";
import { ExecutionStatus } from "../../../domain/enums/ExecutionStatus.ts";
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
import { formatScheduleInKolkata } from "../../../shared/utils/workSchedule.ts";

export interface ReviewWorkPostponementInput {
    issueId: string;
    adminUserId: string;
    decision: "APPROVE" | "REJECT";
    decisionMessage: string;
    serverNow?: Date | undefined;
}

export class ReviewWorkPostponementUseCase {
    constructor(
        private readonly _issueRepository: IIssueRepository,
        private readonly _proposalRepository: IProposalRepository,
        private readonly _notificationRepository?: INotificationRepository,
        private readonly _userRepository: IUserRepository = new UserRepository()
    ) {}

    async execute(input: ReviewWorkPostponementInput) {
        const {
            issueId,
            adminUserId,
            decision,
            decisionMessage,
            serverNow = new Date(),
        } = input;

        if (!Types.ObjectId.isValid(issueId)) {
            throw new ApiError(HttpStatusCode.BAD_REQUEST, "Invalid issue ID.");
        }
        if (!Types.ObjectId.isValid(adminUserId)) {
            throw new ApiError(HttpStatusCode.UNAUTHORIZED, "Invalid admin user ID.");
        }

        const trimmedMessage = decisionMessage?.trim() || "";
        if (!trimmedMessage) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                "An explanatory decision message is required for both approval and rejection."
            );
        }

        const issue = await this._issueRepository.findById(issueId);
        if (!issue || !issue.id) {
            throw new ApiError(HttpStatusCode.NOT_FOUND, "Issue not found.");
        }

        if (issue.status !== IssueStatus.PLANNED) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                `Postponement reviews are only permitted when issue is PLANNED (current: ${issue.status}).`
            );
        }

        const activeRequest = issue.executionDetails?.activePostponementRequest;
        if (
            issue.executionDetails?.executionStatus !== ExecutionStatus.POSTPONEMENT_REQUESTED ||
            !activeRequest ||
            activeRequest.status !== "PENDING"
        ) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                "There is no pending postponement request for this issue."
            );
        }

        const selectedProposal = issue.selectedProposalId
            ? await this._proposalRepository.findById(issue.selectedProposalId)
            : null;
        if (!selectedProposal || !selectedProposal.providerId) {
            throw new ApiError(HttpStatusCode.NOT_FOUND, "Selected proposal not found.");
        }

        const nextExecutionStatus =
            decision === "APPROVE"
                ? ExecutionStatus.POSTPONED
                : activeRequest.previousExecutionStatus || ExecutionStatus.UPCOMING;

        const resolvedRequestRecord = {
            requestId: activeRequest.requestId,
            requestedBy: new Types.ObjectId(activeRequest.requestedBy),
            requestedAt: activeRequest.requestedAt,
            referencedScheduleStartAt: activeRequest.referencedScheduleStartAt,
            reason: activeRequest.reason,
            proofDocument: activeRequest.proofDocument,
            previousExecutionStatus: activeRequest.previousExecutionStatus,
            status: decision === "APPROVE" ? ("APPROVED" as const) : ("REJECTED" as const),
            reviewedBy: new Types.ObjectId(adminUserId),
            reviewedAt: serverNow,
            adminDecisionMessage: trimmedMessage,
        };

        const outboxService = this._notificationRepository
            ? new NotificationOutboxService(this._notificationRepository)
            : null;
        const recipientResolver = new ResolveIssueNotificationRecipientsService(this._userRepository);

        const outboxPayloads: OutboxNotificationPayload[] = [];
        if (this._notificationRepository) {
            if (decision === "APPROVE") {
                outboxPayloads.push({
                    dedupeKey: `WORK_POSTPONEMENT_APPROVED:${issue.id}:${activeRequest.requestId}:${selectedProposal.providerId}`,
                    recipientId: selectedProposal.providerId,
                    type: NotificationType.WORK_POSTPONEMENT_APPROVED,
                    title: "Work Postponement Approved",
                    message: `Your postponement request for "${issue.title}" was approved: ${trimmedMessage}. Please submit a new start date and time.`,
                    issueId: issue.id,
                    proposalId: selectedProposal.id,
                    metadata: { requestId: activeRequest.requestId },
                });

                const relevantUsers = await recipientResolver.getRelevantIssueUserIds({
                    issueId: issue.id,
                    createdBy: issue.createdBy,
                    visibility: issue.visibility,
                    isCommunityIssue: issue.isCommunityIssue,
                    excludeUserIds: [selectedProposal.providerId, adminUserId],
                });

                for (const userId of relevantUsers) {
                    outboxPayloads.push({
                        dedupeKey: `WORK_POSTPONEMENT_APPROVED:${issue.id}:${activeRequest.requestId}:${userId}`,
                        recipientId: userId,
                        type: NotificationType.WORK_POSTPONEMENT_APPROVED,
                        title: "Scheduled Work Postponed",
                        message: `The scheduled work for "${issue.title}" has been postponed. A new date and time will be announced soon.`,
                        issueId: issue.id,
                        proposalId: selectedProposal.id,
                        metadata: { requestId: activeRequest.requestId },
                    });
                }
            } else {
                const activeScheduleLabel = issue.executionDetails?.activeSchedule?.scheduledStartAt
                    ? formatScheduleInKolkata(new Date(issue.executionDetails.activeSchedule.scheduledStartAt))
                    : "the existing schedule";
                outboxPayloads.push({
                    dedupeKey: `WORK_POSTPONEMENT_REJECTED:${issue.id}:${activeRequest.requestId}:${selectedProposal.providerId}`,
                    recipientId: selectedProposal.providerId,
                    type: NotificationType.WORK_POSTPONEMENT_REJECTED,
                    title: "Work Postponement Request Rejected",
                    message: `Your postponement request for "${issue.title}" was rejected: ${trimmedMessage}. The existing schedule (${activeScheduleLabel}) remains active.`,
                    issueId: issue.id,
                    proposalId: selectedProposal.id,
                    metadata: { requestId: activeRequest.requestId },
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
                    "executionDetails.executionStatus": ExecutionStatus.POSTPONEMENT_REQUESTED,
                    "executionDetails.activePostponementRequest.requestId": activeRequest.requestId,
                    "executionDetails.activePostponementRequest.status": "PENDING",
                },
                {
                    $set: {
                        "executionDetails.executionStatus": nextExecutionStatus,
                        "executionDetails.activePostponementRequest": resolvedRequestRecord,
                    },
                    $push: {
                        "executionDetails.postponementHistory": resolvedRequestRecord,
                        "executionDetails.scheduleHistory": {
                            eventType:
                                decision === "APPROVE"
                                    ? "POSTPONEMENT_APPROVED"
                                    : "POSTPONEMENT_REJECTED",
                            previousScheduledStartAt: activeRequest.referencedScheduleStartAt,
                            occurredAt: serverNow,
                            actorId: new Types.ObjectId(adminUserId),
                            actorRole: "ADMIN",
                            publicNote:
                                decision === "APPROVE"
                                    ? "Scheduled work has been postponed. A new date and time will be announced soon."
                                    : "Postponement request was declined; the existing schedule remains active.",
                        },
                    },
                },
                { returnDocument: "after", session }
            ).populate("category", "name");

            if (!updatedDoc) {
                throw new ApiError(
                    HttpStatusCode.CONFLICT,
                    "Postponement request has already been reviewed or issue state changed concurrently."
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
