import { Types, type ClientSession } from "mongoose";
import type { Notification } from "../../domain/entities/Notification.ts";
import type { INotificationRepository } from "../../domain/interface/INotificationRepository.ts";
import type { INotificationRealtimePublisher } from "../../domain/interface/INotificationRealtimePublisher.ts";
import { NotificationType } from "../../domain/enums/NotificationType.ts";
import { NotificationOutboxModel, type NotificationOutboxDocument } from "../../infrastructure/models/NotificationOutboxModel.ts";
import { NotificationRepository } from "../../infrastructure/repositories/NotificationRepository.ts";
import { SocketNotificationPublisher } from "../../infrastructure/socket/SocketNotificationPublisher.ts";
import logger from "../../shared/utils/logger.ts";

export interface OutboxNotificationPayload {
    dedupeKey: string;
    recipientId: string;
    type: NotificationType;
    title: string;
    message: string;
    issueId?: string | undefined;
    proposalId?: string | undefined;
    metadata?: Record<string, unknown> | undefined;
}

const REPEATABLE_NOTIFICATION_TYPES = new Set<NotificationType>([
    NotificationType.WORK_POSTPONEMENT_REQUESTED,
    NotificationType.WORK_POSTPONEMENT_APPROVED,
    NotificationType.WORK_POSTPONEMENT_REJECTED,
    NotificationType.WORK_RESCHEDULED,
    NotificationType.WORK_DELAYED,
    NotificationType.COMPLETION_PROOF_SUBMITTED,
    NotificationType.COMPLETION_PROOF_REJECTED,
]);

/**
 * Provides idempotent post-commit notification dispatch backed by a retryable outbox.
 * Supports transactional enqueueing inside a MongoDB ClientSession as well as
 * immediate post-commit delivery with retryable PENDING fallback.
 */
export class NotificationOutboxService {
    constructor(
        private readonly _notificationRepository: INotificationRepository = new NotificationRepository(),
        private readonly _realtimePublisher: INotificationRealtimePublisher = new SocketNotificationPublisher()
    ) {}

    private async _alreadyDelivered(
        dedupeKey: string,
        recipientId: string,
        issueId: string | undefined,
        type: NotificationType
    ): Promise<boolean> {
        if (typeof this._notificationRepository.existsByDedupeKey === "function") {
            const byKey = await this._notificationRepository.existsByDedupeKey(dedupeKey);
            if (byKey) return true;
            if (REPEATABLE_NOTIFICATION_TYPES.has(type)) {
                return false;
            }
        }

        if (issueId && !REPEATABLE_NOTIFICATION_TYPES.has(type)) {
            return this._notificationRepository.existsForRecipientIssueAndType(
                recipientId,
                issueId,
                type
            );
        }

        return false;
    }

    /**
     * Persists outbox records atomically within the same MongoDB transaction as the
     * domain state change so a crash post-commit never drops notifications.
     */
    async enqueueInTransaction(
        payloads: OutboxNotificationPayload[],
        session: ClientSession
    ): Promise<string[]> {
        if (!payloads.length) return [];
        const now = new Date();
        const dedupeKeys: string[] = [];

        for (const payload of payloads) {
            dedupeKeys.push(payload.dedupeKey);
            await NotificationOutboxModel.findOneAndUpdate(
                { dedupeKey: payload.dedupeKey },
                {
                    $setOnInsert: {
                        dedupeKey: payload.dedupeKey,
                        recipientId: new Types.ObjectId(payload.recipientId),
                        type: payload.type,
                        title: payload.title,
                        message: payload.message,
                        issueId: payload.issueId ? new Types.ObjectId(payload.issueId) : undefined,
                        proposalId: payload.proposalId
                            ? new Types.ObjectId(payload.proposalId)
                            : undefined,
                        metadata: payload.metadata,
                        status: "PENDING",
                        attempts: 0,
                        maxAttempts: 10,
                        nextAttemptAt: now,
                    },
                },
                { upsert: true, session }
            );
        }

        return dedupeKeys;
    }

    private async _deliverSingleOutboxItem(item: NotificationOutboxDocument): Promise<boolean> {
        const recipientId = item.recipientId.toString();
        const issueId = item.issueId ? item.issueId.toString() : undefined;

        const alreadyExists = await this._alreadyDelivered(
            item.dedupeKey,
            recipientId,
            issueId,
            item.type
        );

        let createdNotification: Notification | null = null;
        if (!alreadyExists) {
            try {
                createdNotification = await this._notificationRepository.create({
                    recipientId,
                    type: item.type,
                    title: item.title,
                    message: item.message,
                    issueId,
                    proposalId: item.proposalId ? item.proposalId.toString() : undefined,
                    dedupeKey: item.dedupeKey,
                    metadata: item.metadata,
                    isRead: false,
                });
            } catch (err: unknown) {
                const mongoErr = err as { code?: number };
                if (mongoErr?.code !== 11000) {
                    throw err;
                }
            }
        }

        if (createdNotification) {
            this._realtimePublisher.publish(createdNotification);
        }

        await NotificationOutboxModel.updateOne(
            { _id: item._id },
            {
                $set: {
                    status: "SENT",
                    sentAt: new Date(),
                    lastError: undefined,
                },
            }
        );

        return true;
    }

    /**
     * Best-effort immediate delivery of transactionally-enqueued outbox entries.
     * Failures never throw back to callers; items remain PENDING for retry.
     */
    async deliverByDedupeKeys(dedupeKeys: string[]): Promise<{ delivered: number; queued: number }> {
        if (!dedupeKeys.length) return { delivered: 0, queued: 0 };

        const items = await NotificationOutboxModel.find({
            dedupeKey: { $in: dedupeKeys },
            status: "PENDING",
        });

        let delivered = 0;
        let queued = 0;

        for (const item of items) {
            try {
                await this._deliverSingleOutboxItem(item);
                delivered += 1;
            } catch (err) {
                const nextAttempts = item.attempts + 1;
                const backoffMs = Math.min(60 * 60 * 1000, 30_000 * 2 ** Math.min(nextAttempts, 8));
                const nextStatus = nextAttempts >= item.maxAttempts ? "FAILED" : "PENDING";

                logger.warn(
                    { dedupeKey: item.dedupeKey, err: (err as Error)?.message },
                    "Post-commit outbox immediate delivery failed; remaining in outbox for retry."
                );

                await NotificationOutboxModel.updateOne(
                    { _id: item._id },
                    {
                        $set: {
                            status: nextStatus,
                            attempts: nextAttempts,
                            nextAttemptAt: new Date(Date.now() + backoffMs),
                            lastError: ((err as Error)?.message || "Delivery failed").slice(0, 1000),
                        },
                    }
                ).catch(() => {});
                queued += 1;
            }
        }

        return { delivered, queued };
    }

    async dispatchWithOutboxFallback(
        payload: OutboxNotificationPayload
    ): Promise<{ delivered: boolean; queued: boolean }> {
        try {
            const alreadyExists = await this._alreadyDelivered(
                payload.dedupeKey,
                payload.recipientId,
                payload.issueId,
                payload.type
            );
            if (alreadyExists) {
                await NotificationOutboxModel.updateOne(
                    { dedupeKey: payload.dedupeKey, status: { $ne: "SENT" } },
                    { $set: { status: "SENT", sentAt: new Date() } }
                ).catch(() => {});
                return { delivered: true, queued: false };
            }

            let createdNotification: Notification | null = null;
            try {
                createdNotification = await this._notificationRepository.create({
                    recipientId: payload.recipientId,
                    type: payload.type,
                    title: payload.title,
                    message: payload.message,
                    issueId: payload.issueId,
                    proposalId: payload.proposalId,
                    dedupeKey: payload.dedupeKey,
                    metadata: payload.metadata,
                    isRead: false,
                });
            } catch (err: unknown) {
                const mongoErr = err as { code?: number };
                if (mongoErr?.code !== 11000) {
                    throw err;
                }
            }

            if (createdNotification) {
                this._realtimePublisher.publish(createdNotification);
            }

            await NotificationOutboxModel.updateOne(
                { dedupeKey: payload.dedupeKey },
                { $set: { status: "SENT", sentAt: new Date() } }
            ).catch(() => {});

            return { delivered: true, queued: false };
        } catch (err) {
            const errorMessage = (err as Error)?.message || "Notification delivery failed";
            logger.warn(
                { dedupeKey: payload.dedupeKey, err: errorMessage },
                "Immediate notification dispatch failed; persisting to notification outbox for retry."
            );

            try {
                await NotificationOutboxModel.findOneAndUpdate(
                    { dedupeKey: payload.dedupeKey },
                    {
                        $setOnInsert: {
                            dedupeKey: payload.dedupeKey,
                            recipientId: new Types.ObjectId(payload.recipientId),
                            type: payload.type,
                            title: payload.title,
                            message: payload.message,
                            issueId: payload.issueId ? new Types.ObjectId(payload.issueId) : undefined,
                            proposalId: payload.proposalId
                                ? new Types.ObjectId(payload.proposalId)
                                : undefined,
                            metadata: payload.metadata,
                            status: "PENDING",
                            maxAttempts: 10,
                        },
                        $inc: { attempts: 1 },
                        $set: {
                            lastError: errorMessage.slice(0, 1000),
                            nextAttemptAt: new Date(Date.now() + 30_000),
                        },
                    },
                    { upsert: true }
                );
                return { delivered: false, queued: true };
            } catch (outboxErr) {
                logger.error(
                    { dedupeKey: payload.dedupeKey, err: (outboxErr as Error)?.message },
                    "Failed to persist notification outbox entry after notification failure."
                );
                return { delivered: false, queued: false };
            }
        }
    }

    async processPending(limit: number = 20): Promise<{ processed: number; sent: number }> {
        const now = new Date();
        const pendingItems = await NotificationOutboxModel.find({
            status: "PENDING",
            nextAttemptAt: { $lte: now },
        })
            .sort({ nextAttemptAt: 1 })
            .limit(limit);

        let sent = 0;

        for (const item of pendingItems) {
            try {
                await this._deliverSingleOutboxItem(item);
                sent += 1;
            } catch (err) {
                const nextAttempts = item.attempts + 1;
                const backoffMs = Math.min(60 * 60 * 1000, 30_000 * 2 ** Math.min(nextAttempts, 8));
                const nextStatus = nextAttempts >= item.maxAttempts ? "FAILED" : "PENDING";

                await NotificationOutboxModel.updateOne(
                    { _id: item._id },
                    {
                        $set: {
                            status: nextStatus,
                            attempts: nextAttempts,
                            nextAttemptAt: new Date(Date.now() + backoffMs),
                            lastError: ((err as Error)?.message || "Retry failed").slice(0, 1000),
                        },
                    }
                ).catch(() => {});
            }
        }

        return { processed: pendingItems.length, sent };
    }
}

export function startNotificationOutboxWorker(intervalMs: number = 60_000): NodeJS.Timeout {
    const outboxService = new NotificationOutboxService();
    const timer = setInterval(() => {
        void outboxService.processPending().catch((err) => {
            logger.error({ err: (err as Error)?.message }, "Notification outbox worker tick failed");
        });
    }, intervalMs);
    timer.unref();
    return timer;
}
