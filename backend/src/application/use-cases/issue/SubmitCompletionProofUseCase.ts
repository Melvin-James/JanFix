import mongoose, { Types } from "mongoose";
import { HttpStatusCode } from "../../../shared/enums/HttpStatusCode.ts";
import ApiError from "../../../shared/utils/apiError.ts";
import { IssueStatus } from "../../../domain/enums/IssueStatus.ts";
import { ExecutionStatus } from "../../../domain/enums/ExecutionStatus.ts";
import { ProposalStatus } from "../../../domain/enums/ProposalStatus.ts";
import { AccountStatus } from "../../../domain/enums/AccountStatus.ts";
import { ApplicationStatus } from "../../../domain/enums/ApplicationStatus.ts";
import { ProviderStatus } from "../../../domain/enums/ProviderStatus.ts";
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
import {
    formatScheduleInKolkata,
    getEffectiveExecutionStatus,
    resolveScheduledCompletionAt,
} from "../../../shared/utils/workSchedule.ts";

export interface SubmitCompletionProofOptions {
    description?: string | undefined;
    serverNow?: Date | undefined;
}

export class SubmitCompletionProofUseCase {
    constructor(
        private readonly _issueRepository: IIssueRepository,
        private readonly _proposalRepository: IProposalRepository,
        private readonly _notificationRepository?: INotificationRepository,
        private readonly _userRepository: IUserRepository = new UserRepository()
    ) {}

    async execute(
        issueId: string,
        providerUserId: string,
        proofs: UploadedFile[],
        optionsOrDescription?: SubmitCompletionProofOptions | string,
        serverNowArg?: Date
    ) {
        const description =
            typeof optionsOrDescription === "string"
                ? optionsOrDescription.trim()
                : optionsOrDescription?.description?.trim();
        const serverNow =
            typeof optionsOrDescription === "object" && optionsOrDescription !== null
                ? optionsOrDescription.serverNow ?? serverNowArg ?? new Date()
                : serverNowArg ?? new Date();

        if (!Types.ObjectId.isValid(issueId)) {
            throw new ApiError(HttpStatusCode.BAD_REQUEST, "Invalid issue ID.");
        }
        if (!Types.ObjectId.isValid(providerUserId)) {
            throw new ApiError(HttpStatusCode.UNAUTHORIZED, "Invalid provider user ID.");
        }

        if (!Array.isArray(proofs) || proofs.length === 0) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                "At least one completion proof photo is required."
            );
        }

        if (description && description.length > 2000) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                "Completion description cannot exceed 2000 characters."
            );
        }

        // 3. Verify provider account is authorized and active
        const providerUser = await this._userRepository.findById(providerUserId);
        if (
            !providerUser ||
            providerUser.accountStatus === AccountStatus.BLOCKED ||
            !providerUser.providerProfile ||
            providerUser.providerProfile.status.applicationStatus !== ApplicationStatus.APPROVED ||
            providerUser.providerProfile.status.providerStatus !== ProviderStatus.ACTIVE
        ) {
            throw new ApiError(
                HttpStatusCode.FORBIDDEN,
                "Active approved service provider account is required to submit completion."
            );
        }

        const issue = await this._issueRepository.findById(issueId);
        if (!issue || !issue.id) {
            throw new ApiError(HttpStatusCode.NOT_FOUND, "Issue not found.");
        }

        // 1. Issue lifecycle guard
        if (issue.status !== IssueStatus.PLANNED) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                `Completion proof can only be submitted when issue is in PLANNED status (current: ${issue.status}).`
            );
        }

        if (!issue.selectedProposalId) {
            throw new ApiError(HttpStatusCode.BAD_REQUEST, "No proposal selected for this issue.");
        }

        // 2. Selected provider ownership guard
        const selectedProposal = await this._proposalRepository.findById(issue.selectedProposalId);
        if (
            !selectedProposal ||
            selectedProposal.status !== ProposalStatus.SELECTED ||
            selectedProposal.issueId !== issue.id ||
            selectedProposal.providerId !== providerUserId
        ) {
            throw new ApiError(
                HttpStatusCode.FORBIDDEN,
                "Only the selected service provider can submit completion proof."
            );
        }

        // 5. No duplicate pending submission guard
        if (issue.executionDetails?.completionStatus === "PENDING") {
            throw new ApiError(
                HttpStatusCode.CONFLICT,
                "A completion submission is already pending admin verification."
            );
        }

        // 4. Execution started guard
        const execStatus = getEffectiveExecutionStatus(issue);
        if (
            execStatus === ExecutionStatus.POSTPONEMENT_REQUESTED ||
            execStatus === ExecutionStatus.POSTPONED
        ) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                `Completion proof cannot be submitted while work execution is ${execStatus}.`
            );
        }

        if (execStatus !== ExecutionStatus.ONGOING || !issue.executionDetails?.actualStartedAt) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                "Work must be marked as started before submitting completion proof."
            );
        }

        // 6 & 7. Validate active/proposal schedule and enforce scheduled completion threshold
        const scheduledCompletionAt = resolveScheduledCompletionAt(
            issue,
            selectedProposal.executionRoadmap
        );

        if (serverNow.getTime() < scheduledCompletionAt.getTime()) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                `Completion cannot be submitted before the scheduled completion time (${formatScheduleInKolkata(scheduledCompletionAt)}, ${scheduledCompletionAt.toISOString()}).`
            );
        }

        const outboxService = this._notificationRepository
            ? new NotificationOutboxService(this._notificationRepository)
            : null;
        const adminIds = this._notificationRepository
            ? await this._userRepository.findAdminIds()
            : [];
        const submissionKey = `${serverNow.getTime()}`;

        const outboxPayloads: OutboxNotificationPayload[] = adminIds.map((adminId) => ({
            dedupeKey: `COMPLETION_PROOF_SUBMITTED:${issue.id}:${submissionKey}:${adminId}`,
            recipientId: adminId,
            type: NotificationType.COMPLETION_PROOF_SUBMITTED,
            title: "Completion Proof Submitted",
            message: `The selected provider submitted completion proof for "${issue.title}" and is awaiting admin review.`,
            issueId: issue.id!,
            proposalId: selectedProposal.id,
            metadata: {
                submittedAt: serverNow.toISOString(),
                scheduledCompletionAt: scheduledCompletionAt.toISOString(),
                proofCount: proofs.length,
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
                    "executionDetails.executionStatus": ExecutionStatus.ONGOING,
                    "executionDetails.actualStartedAt": { $exists: true },
                    "executionDetails.completionStatus": { $ne: "PENDING" },
                },
                {
                    $set: {
                        "executionDetails.completionProofs": proofs,
                        ...(description
                            ? { "executionDetails.completionDescription": description }
                            : {}),
                        "executionDetails.completionSubmittedAt": serverNow,
                        "executionDetails.completionStatus": "PENDING",
                    },
                    $unset: {
                        ...(!description ? { "executionDetails.completionDescription": 1 } : {}),
                        "executionDetails.completionReviewedBy": 1,
                        "executionDetails.completionReviewedAt": 1,
                        "executionDetails.completionRejectionReason": 1,
                    },
                    $push: {
                        "executionDetails.completionReviewHistory": {
                            status: "PENDING",
                            ...(description ? { description } : {}),
                            proofCount: proofs.length,
                            submittedAt: serverNow,
                            submittedBy: new Types.ObjectId(providerUserId),
                        },
                        "executionDetails.scheduleHistory": {
                            eventType: "COMPLETION_SUBMITTED",
                            scheduleVersion: issue.executionDetails?.activeSchedule?.version,
                            occurredAt: serverNow,
                            actorId: new Types.ObjectId(providerUserId),
                            actorRole: "PROVIDER",
                            publicNote: `Completion proof (${proofs.length} photo${proofs.length === 1 ? "" : "s"}) submitted for admin verification.`,
                        },
                    },
                },
                { returnDocument: "after", session }
            ).populate("category", "name");

            if (!updatedDoc) {
                throw new ApiError(
                    HttpStatusCode.CONFLICT,
                    "Completion submission conflicted with a pending review or concurrent state change."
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
