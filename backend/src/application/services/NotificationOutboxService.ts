import { Types } from "mongoose";
import type { INotificationRepository } from "../../domain/interface/INotificationRepository.ts";
import type { NotificationType } from "../../domain/enums/NotificationType.ts";
import { NotificationOutboxModel } from "../../infrastructure/models/NotificationOutboxModel.ts";
import { NotificationRepository } from "../../infrastructure/repositories/NotificationRepository.ts";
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

/**
 * Provides idempotent post-commit notification dispatch backed by a retryable outbox.
 * Never throws back to payment/webhook callers; failed deliveries are persisted as PENDING
 * and retried with exponential backoff.
 */
export class NotificationOutboxService {
    constructor(
        private readonly _notificationRepository: INotificationRepository = new NotificationRepository()
    ) {}

    async dispatchWithOutboxFallback(
        payload: OutboxNotificationPayload
    ): Promise<{ delivered: boolean; queued: boolean }> {
        try {
            if (payload.issueId) {
                const alreadyExists =
                    await this._notificationRepository.existsForRecipientIssueAndType(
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
            }

            await this._notificationRepository.create({
                recipientId: payload.recipientId,
                type: payload.type,
                title: payload.title,
                message: payload.message,
                issueId: payload.issueId,
                proposalId: payload.proposalId,
                metadata: payload.metadata,
                isRead: false,
            });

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
                const recipientId = item.recipientId.toString();
                const issueId = item.issueId ? item.issueId.toString() : undefined;

                const alreadyExists = issueId
                    ? await this._notificationRepository.existsForRecipientIssueAndType(
                          recipientId,
                          issueId,
                          item.type
                      )
                    : false;

                if (!alreadyExists) {
                    await this._notificationRepository.create({
                        recipientId,
                        type: item.type,
                        title: item.title,
                        message: item.message,
                        issueId,
                        proposalId: item.proposalId ? item.proposalId.toString() : undefined,
                        metadata: item.metadata,
                        isRead: false,
                    });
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
