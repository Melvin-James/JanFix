import mongoose, { Types } from "mongoose";
import { IssueStatus } from "../../domain/enums/IssueStatus.ts";
import { ExecutionStatus } from "../../domain/enums/ExecutionStatus.ts";
import { ProposalFundingType } from "../../domain/enums/ProposalFundingType.ts";
import { NotificationType } from "../../domain/enums/NotificationType.ts";
import type { INotificationRepository } from "../../domain/interface/INotificationRepository.ts";
import type { IProposalRepository } from "../../domain/interface/IProposalRepository.ts";
import type { IUserRepository } from "../../domain/interface/IUserRepository.ts";
import { IssueModel } from "../../infrastructure/models/IssueModel.ts";
import { NotificationRepository } from "../../infrastructure/repositories/NotificationRepository.ts";
import { ProposalRepository } from "../../infrastructure/repositories/ProposalRepository.ts";
import { UserRepository } from "../../infrastructure/repositories/UserRepository.ts";
import {
    NotificationOutboxService,
    type OutboxNotificationPayload,
} from "./NotificationOutboxService.ts";
import { ResolveIssueNotificationRecipientsService } from "./ResolveIssueNotificationRecipientsService.ts";
import {
    WORK_START_GRACE_PERIOD_MS,
    formatScheduleInKolkata,
} from "../../shared/utils/workSchedule.ts";
import logger from "../../shared/utils/logger.ts";

export interface DelayDetectorRunSummary {
    scanned: number;
    markedDelayed: number;
    missingScheduleFlagged: number;
}

export class DelayedWorkDetectorService {
    constructor(
        private readonly _proposalRepository: IProposalRepository = new ProposalRepository(),
        private readonly _notificationRepository: INotificationRepository = new NotificationRepository(),
        private readonly _userRepository: IUserRepository = new UserRepository()
    ) {}

    async processOnce(
        serverNow: Date = new Date(),
        batchSize: number = 50
    ): Promise<DelayDetectorRunSummary> {
        const cutoff = new Date(serverNow.getTime() - WORK_START_GRACE_PERIOD_MS);

        const candidates = await IssueModel.find({
            status: IssueStatus.PLANNED,
            "executionDetails.executionStatus": {
                $in: [ExecutionStatus.UPCOMING, ExecutionStatus.RESCHEDULED],
            },
            "executionDetails.activeSchedule.scheduledStartAt": {
                $type: "date",
                $lte: cutoff,
            },
            "executionDetails.actualStartedAt": { $exists: false },
            "executionDetails.activePostponementRequest.status": { $ne: "PENDING" },
        })
            .select(
                "_id title createdBy visibility isCommunityIssue selectedProposalId executionDetails.executionStatus executionDetails.activeSchedule"
            )
            .limit(batchSize)
            .lean();

        const outboxService = new NotificationOutboxService(this._notificationRepository);
        const recipientResolver = new ResolveIssueNotificationRecipientsService(this._userRepository);

        let markedDelayed = 0;

        for (const candidate of candidates) {
            const scheduledStartAt = candidate.executionDetails?.activeSchedule?.scheduledStartAt;
            const currentExecStatus = candidate.executionDetails?.executionStatus;
            if (!scheduledStartAt || !currentExecStatus) continue;

            const scheduledStartDate = new Date(scheduledStartAt);
            if (Number.isNaN(scheduledStartDate.getTime())) continue;
            if (scheduledStartDate.getTime() > cutoff.getTime()) continue;

            const issueId = candidate._id.toString();
            const scheduleEpochMs = scheduledStartDate.getTime();
            const formattedSchedule = formatScheduleInKolkata(scheduledStartDate);

            const selectedProposal = candidate.selectedProposalId
                ? await this._proposalRepository.findById(candidate.selectedProposalId.toString())
                : null;
            const providerId = selectedProposal?.providerId;

            const [adminIds, relevantUsers] = await Promise.all([
                recipientResolver.getAdminIds(providerId ? [providerId] : []),
                recipientResolver.getRelevantIssueUserIds({
                    issueId,
                    createdBy: candidate.createdBy?.toString(),
                    visibility: candidate.visibility,
                    isCommunityIssue: Boolean(candidate.isCommunityIssue),
                    excludeUserIds: providerId ? [providerId] : [],
                }),
            ]);

            const outboxPayloads: OutboxNotificationPayload[] = [];
            if (providerId) {
                outboxPayloads.push({
                    dedupeKey: `WORK_DELAYED:${issueId}:${scheduleEpochMs}:${providerId}`,
                    recipientId: providerId,
                    type: NotificationType.WORK_DELAYED,
                    title: "Work Start Marked Delayed",
                    message: `Work for "${candidate.title}" was scheduled for ${formattedSchedule} and has exceeded the 30-minute start window. Please mark work as started once you begin.`,
                    issueId,
                    proposalId: selectedProposal?.id,
                    metadata: {
                        scheduledStartAt: scheduledStartDate.toISOString(),
                        delayedDetectedAt: serverNow.toISOString(),
                    },
                });
            }

            const nonProviderAdminIds = new Set(adminIds);
            for (const adminId of nonProviderAdminIds) {
                outboxPayloads.push({
                    dedupeKey: `WORK_DELAYED:${issueId}:${scheduleEpochMs}:${adminId}`,
                    recipientId: adminId,
                    type: NotificationType.WORK_DELAYED,
                    title: "Provider Work Delayed",
                    message: `Work on "${candidate.title}" (scheduled for ${formattedSchedule}) has not started within the 30-minute grace period and is now marked DELAYED.`,
                    issueId,
                    proposalId: selectedProposal?.id,
                    metadata: {
                        scheduledStartAt: scheduledStartDate.toISOString(),
                        delayedDetectedAt: serverNow.toISOString(),
                    },
                });
            }

            for (const userId of relevantUsers) {
                if (nonProviderAdminIds.has(userId)) continue;
                outboxPayloads.push({
                    dedupeKey: `WORK_DELAYED:${issueId}:${scheduleEpochMs}:${userId}`,
                    recipientId: userId,
                    type: NotificationType.WORK_DELAYED,
                    title: "Scheduled Work Delayed",
                    message: `Work on "${candidate.title}" scheduled for ${formattedSchedule} has been delayed. Updates will follow as soon as work begins.`,
                    issueId,
                    proposalId: selectedProposal?.id,
                    metadata: {
                        scheduledStartAt: scheduledStartDate.toISOString(),
                        delayedDetectedAt: serverNow.toISOString(),
                    },
                });
            }

            const session = await mongoose.startSession();
            let enqueuedDedupeKeys: string[] = [];
            let transitioned = false;

            try {
                session.startTransaction();

                const claimed = await IssueModel.findOneAndUpdate(
                    {
                        _id: new Types.ObjectId(issueId),
                        status: IssueStatus.PLANNED,
                        "executionDetails.executionStatus": currentExecStatus,
                        "executionDetails.activeSchedule.scheduledStartAt": scheduledStartDate,
                        "executionDetails.actualStartedAt": { $exists: false },
                        "executionDetails.activePostponementRequest.status": { $ne: "PENDING" },
                    },
                    {
                        $set: {
                            "executionDetails.executionStatus": ExecutionStatus.DELAYED,
                            "executionDetails.delayedDetectedAt": serverNow,
                        },
                        $push: {
                            "executionDetails.scheduleHistory": {
                                eventType: "MARKED_DELAYED",
                                previousScheduledStartAt: scheduledStartDate,
                                occurredAt: serverNow,
                                actorRole: "SYSTEM",
                                publicNote: `Work did not commence within 30 minutes of scheduled start (${formattedSchedule}).`,
                            },
                        },
                    },
                    { returnDocument: "after", session }
                );

                if (claimed) {
                    transitioned = true;
                    if (outboxPayloads.length > 0) {
                        enqueuedDedupeKeys = await outboxService.enqueueInTransaction(
                            outboxPayloads,
                            session
                        );
                    }
                    await session.commitTransaction();
                } else {
                    await session.abortTransaction();
                }
            } catch (err) {
                await session.abortTransaction();
                logger.error(
                    { issueId, err: (err as Error)?.message },
                    "Failed to mark delayed work atomically"
                );
            } finally {
                session.endSession();
            }

            if (transitioned) {
                markedDelayed += 1;
                if (enqueuedDedupeKeys.length > 0) {
                    await outboxService.deliverByDedupeKeys(enqueuedDedupeKeys);
                }
            }
        }

        // Identify released community-funded PLANNED issues lacking a valid active schedule (legacy/broken)
        // Never invent dates or mark them DELAYED; surface once to admins for attention.
        const missingScheduleIssues = await IssueModel.find({
            status: IssueStatus.PLANNED,
            "fundingSnapshot.fundingType": ProposalFundingType.COMMUNITY_FUNDING,
            "fundingSnapshot.operationalSupportReleasedAt": { $exists: true, $ne: null },
            "executionDetails.executionStatus": {
                $nin: [ExecutionStatus.ONGOING, ExecutionStatus.POSTPONED],
            },
            $or: [
                { "executionDetails.activeSchedule.scheduledStartAt": { $exists: false } },
                { "executionDetails.activeSchedule.scheduledStartAt": null },
            ],
        })
            .select("_id title")
            .limit(batchSize)
            .lean();

        let missingScheduleFlagged = 0;
        if (missingScheduleIssues.length > 0) {
            const adminIds = await recipientResolver.getAdminIds();
            for (const legacyIssue of missingScheduleIssues) {
                missingScheduleFlagged += 1;
                const issueId = legacyIssue._id.toString();
                logger.warn(
                    { issueId },
                    "PLANNED issue with released operational support is missing a valid activeSchedule.scheduledStartAt; skipping delay detection and flagging for admin attention."
                );

                for (const adminId of adminIds) {
                    await outboxService.dispatchWithOutboxFallback({
                        dedupeKey: `MISSING_SCHEDULE_ATTENTION:${issueId}:${adminId}`,
                        recipientId: adminId,
                        type: NotificationType.SYSTEM,
                        title: "Missing Work Schedule Attention",
                        message: `Project "${legacyIssue.title}" has released operational support but lacks a valid scheduled start timestamp. Please review it under Provider Releases → Awaiting Completion.`,
                        issueId,
                        metadata: { missingSchedule: true },
                    });
                }
            }
        }

        return {
            scanned: candidates.length,
            markedDelayed,
            missingScheduleFlagged,
        };
    }
}

export function startDelayedWorkDetectorWorker(intervalMs: number = 60_000): NodeJS.Timeout {
    const detector = new DelayedWorkDetectorService();
    let isRunning = false;

    const tick = async () => {
        if (isRunning) return;
        isRunning = true;
        try {
            await detector.processOnce();
        } catch (err) {
            logger.error(
                { err: (err as Error)?.message },
                "Delayed work detector worker tick failed"
            );
        } finally {
            isRunning = false;
        }
    };

    const timer = setInterval(() => {
        void tick();
    }, intervalMs);
    timer.unref();
    return timer;
}
