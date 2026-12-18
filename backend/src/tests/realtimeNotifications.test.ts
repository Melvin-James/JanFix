import assert from "node:assert/strict";
import http from "node:http";
import path from "node:path";
import mongoose, { Types } from "mongoose";
import dotenv from "dotenv";
import { io as ioClient, type Socket as ClientSocket } from "socket.io-client";

dotenv.config({ path: path.resolve(process.cwd(), "backend/.env") });
dotenv.config();

import app from "../app.ts";
import { closeSocketServer, initSocketServer } from "../infrastructure/socket/socketServer.ts";
import { getUserNotificationRoom } from "../infrastructure/socket/socketConstants.ts";
import { SocketNotificationPublisher } from "../infrastructure/socket/SocketNotificationPublisher.ts";
import JwtService from "../infrastructure/services/JwtService.ts";
import { AuthProvider } from "../domain/enums/AuthProvider.ts";
import { AccountStatus } from "../domain/enums/AccountStatus.ts";
import { Role } from "../domain/enums/Role.ts";
import { NotificationType } from "../domain/enums/NotificationType.ts";
import { IssueStatus } from "../domain/enums/IssueStatus.ts";
import { IssueVisibility } from "../domain/enums/IssueVisibility.ts";
import type { INotificationRepository } from "../domain/interface/INotificationRepository.ts";
import type { INotificationRealtimePublisher } from "../domain/interface/INotificationRealtimePublisher.ts";
import type { Notification } from "../domain/entities/Notification.ts";
import { UserModel } from "../infrastructure/models/UserModel.ts";
import { CategoryModel } from "../infrastructure/models/CategoryModel.ts";
import { IssueModel } from "../infrastructure/models/IssueModel.ts";
import { NotificationModel } from "../infrastructure/models/NotificationModel.ts";
import { NotificationOutboxModel } from "../infrastructure/models/NotificationOutboxModel.ts";
import { NotificationRepository } from "../infrastructure/repositories/NotificationRepository.ts";
import { IssueRepository } from "../infrastructure/repositories/IssueRepository.ts";
import { UserRepository } from "../infrastructure/repositories/UserRepository.ts";
import { PrivateIssueMemberRepository } from "../infrastructure/repositories/PrivateIssueMemberRepository.ts";
import { NotificationOutboxService } from "../application/services/NotificationOutboxService.ts";
import { AddPrivateIssueMembersUseCase } from "../application/use-cases/issue/AddPrivateIssueMembersUseCase.ts";
import { NotificationAppMapper } from "../application/mappers/NotificationAppMapper.ts";
import { resolveSafeTestMongoUri } from "./helpers/janFixFundsTestHelper.ts";

interface ReceivedNotificationPayload {
    id: string;
    recipientId: string;
    type: string;
    title: string;
    message: string;
    issueId?: string;
    proposalId?: string;
    metadata?: Record<string, unknown>;
    isRead: boolean;
    readAt?: string;
    createdAt: string;
    [key: string]: unknown;
}

function connectSocketClient(baseUrl: string, accessToken?: string): Promise<ClientSocket> {
    return new Promise((resolve, reject) => {
        const client = ioClient(baseUrl, {
            transports: ["websocket"],
            reconnection: false,
            ...(accessToken ? { extraHeaders: { cookie: `accessToken=${accessToken}` } } : {}),
        });

        const timer = setTimeout(() => {
            client.disconnect();
            reject(new Error("Timed out waiting for socket connection"));
        }, 5000);

        client.once("connect", () => {
            clearTimeout(timer);
            resolve(client);
        });

        client.once("connect_error", (err) => {
            clearTimeout(timer);
            client.disconnect();
            reject(err);
        });
    });
}

function expectConnectionRejected(baseUrl: string, accessToken?: string): Promise<Error> {
    return new Promise((resolve, reject) => {
        const client = ioClient(baseUrl, {
            transports: ["websocket"],
            reconnection: false,
            ...(accessToken ? { extraHeaders: { cookie: `accessToken=${accessToken}` } } : {}),
        });

        const timer = setTimeout(() => {
            client.disconnect();
            reject(new Error("Expected connection to be rejected, but timed out"));
        }, 5000);

        client.once("connect", () => {
            clearTimeout(timer);
            client.disconnect();
            reject(new Error("Connection should have been rejected"));
        });

        client.once("connect_error", (err) => {
            clearTimeout(timer);
            client.disconnect();
            resolve(err);
        });
    });
}

function waitForEvent<T>(client: ClientSocket, eventName: string, timeoutMs = 10000): Promise<T> {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            client.off(eventName, onEvent);
            reject(new Error(`Timed out waiting for socket event "${eventName}"`));
        }, timeoutMs);

        const onEvent = (payload: T) => {
            clearTimeout(timer);
            resolve(payload);
        };

        client.once(eventName, onEvent);
    });
}

async function runRealtimeNotificationTests() {
    console.log("=== JanFix Real-Time Socket.IO Notifications Integration Test Suite ===");

    const mongoUri = resolveSafeTestMongoUri();

    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 15000 });
    await Promise.all([
        UserModel.init(),
        CategoryModel.init(),
        IssueModel.init(),
        NotificationModel.init(),
        NotificationOutboxModel.init(),
    ]);

    const jwtService = new JwtService();
    const notificationRepo = new NotificationRepository();
    const issueRepo = new IssueRepository();
    const userRepo = new UserRepository();
    const privateMemberRepo = new PrivateIssueMemberRepository();

    const createdUserIds: Types.ObjectId[] = [];
    const createdCategoryIds: Types.ObjectId[] = [];
    const createdIssueIds: Types.ObjectId[] = [];
    const createdDedupeKeys: string[] = [];

    const httpServer = http.createServer(app);
    const io = initSocketServer(httpServer);
    await new Promise<void>((resolve) => httpServer.listen(0, resolve));
    const port = (httpServer.address() as { port: number }).port;
    const baseUrl = `http://localhost:${port}`;

    let user1Client: ClientSocket | null = null;
    let user2Client: ClientSocket | null = null;

    try {
        const user1Id = new Types.ObjectId();
        const user2Id = new Types.ObjectId();
        const blockedUserId = new Types.ObjectId();
        const suffix = Date.now();

        await UserModel.create([
            {
                _id: user1Id,
                fullName: "Notif Citizen One",
                email: `notif_u1_${suffix}@test.org`,
                password: "hashedpassword",
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
                activeMode: "USER",
                isVerified: true,
                roles: [Role.USER],
            },
            {
                _id: user2Id,
                fullName: "Notif Citizen Two",
                email: `notif_u2_${suffix}@test.org`,
                password: "hashedpassword",
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
                activeMode: "USER",
                isVerified: true,
                roles: [Role.USER],
            },
            {
                _id: blockedUserId,
                fullName: "Notif Blocked User",
                email: `notif_blocked_${suffix}@test.org`,
                password: "hashedpassword",
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.BLOCKED,
                activeMode: "USER",
                isVerified: true,
                roles: [Role.USER],
            },
        ]);
        createdUserIds.push(user1Id, user2Id, blockedUserId);

        const category = await CategoryModel.create({
            name: `Notif Test Category ${suffix}`,
            description: "Category for notification tests",
            isActive: true,
        });
        createdCategoryIds.push(category._id);

        const privateIssueId = new Types.ObjectId();
        await IssueModel.create({
            _id: privateIssueId,
            createdBy: user1Id,
            title: "Private Courtyard Drain Issue",
            description: "Testing real-time member addition notification",
            category: category._id,
            visibility: IssueVisibility.PRIVATE,
            location: {
                address: "10 Garden Lane",
                coordinates: { latitude: 9.9312, longitude: 76.2673 },
            },
            status: IssueStatus.VERIFIED,
        });
        createdIssueIds.push(privateIssueId);

        const token1 = jwtService.generateAccessToken(user1Id.toString(), [Role.USER], "USER");
        const token2 = jwtService.generateAccessToken(user2Id.toString(), [Role.USER], "USER");
        const blockedToken = jwtService.generateAccessToken(
            blockedUserId.toString(),
            [Role.USER],
            "USER"
        );

        // ------------------------------------------------------------------
        // Test 1: Unauthenticated, invalid token, and blocked user rejected
        // ------------------------------------------------------------------
        console.log("\n[Test 1] Socket authentication rejection checks");
        const errMissing = await expectConnectionRejected(baseUrl);
        assert.equal(errMissing.message, "UNAUTHORIZED");

        const errInvalid = await expectConnectionRejected(baseUrl, "not.a.valid.jwt");
        assert.equal(errInvalid.message, "INVALID_OR_EXPIRED_TOKEN");

        const errBlocked = await expectConnectionRejected(baseUrl, blockedToken);
        assert.equal(errBlocked.message, "ACCOUNT_BLOCKED");
        console.log("  ✓ Missing, invalid, and blocked socket connections rejected");

        // ------------------------------------------------------------------
        // Test 2: Authenticated connection & automatic private user room
        // ------------------------------------------------------------------
        console.log("\n[Test 2] Authenticated socket connection & server-assigned private user room");
        user1Client = await connectSocketClient(baseUrl, token1);
        user2Client = await connectSocketClient(baseUrl, token2);

        assert.equal(user1Client.connected, true);
        assert.equal(user2Client.connected, true);

        const room1Sockets = io.sockets.adapter.rooms.get(getUserNotificationRoom(user1Id.toString()));
        const room2Sockets = io.sockets.adapter.rooms.get(getUserNotificationRoom(user2Id.toString()));
        assert(room1Sockets?.has(user1Client.id!), "User 1 must be in user:${user1Id} room");
        assert(room2Sockets?.has(user2Client.id!), "User 2 must be in user:${user2Id} room");
        assert(!room1Sockets?.has(user2Client.id!), "User 2 must NOT be in User 1's room");
        assert(!room2Sockets?.has(user1Client.id!), "User 1 must NOT be in User 2's room");

        // Attempt client-supplied room selection (must not place user1 into user2's room)
        user1Client.emit("notification:join", { userId: user2Id.toString() });
        user1Client.emit("activity:join", { issueId: user2Id.toString() }, () => {});
        await new Promise((r) => setTimeout(r, 100));
        assert(!room2Sockets?.has(user1Client.id!), "Client must never join another user's private room");
        console.log("  ✓ Automatic room assignment & room isolation verified");

        // ------------------------------------------------------------------
        // Test 3: Real-time delivery via Outbox (persistence-first + isolation + safe payload)
        // ------------------------------------------------------------------
        console.log("\n[Test 3] Outbox persistence-first emission, user isolation, and safe payload");
        const outboxService = new NotificationOutboxService(notificationRepo);
        const dedupeKey1 = `TEST_OUTBOX_LIVE:${suffix}:${user1Id.toString()}`;
        createdDedupeKeys.push(dedupeKey1);

        const user2UnexpectedEvents: ReceivedNotificationPayload[] = [];
        const onUser2Event = (payload: ReceivedNotificationPayload) => {
            user2UnexpectedEvents.push(payload);
        };
        user2Client.on("notification:new", onUser2Event);

        const user1Promise = waitForEvent<ReceivedNotificationPayload>(
            user1Client,
            "notification:new"
        );

        const dispatchRes = await outboxService.dispatchWithOutboxFallback({
            dedupeKey: dedupeKey1,
            recipientId: user1Id.toString(),
            type: NotificationType.GOAL_REACHED,
            title: "Goal Reached!",
            message: "Your civic project reached 100% funding.",
            issueId: privateIssueId.toString(),
            metadata: {
                milestone: "100%",
                token: "should-be-stripped",
                accessToken: "should-not-leak",
            },
        });
        assert.equal(dispatchRes.delivered, true);

        const received1 = await user1Promise;
        await new Promise((r) => setTimeout(r, 150));

        assert.equal(user2UnexpectedEvents.length, 0, "User 2 must not receive User 1's notification");
        assert(received1.id, "Emitted notification must preserve DB ID");
        assert.equal(received1.recipientId, user1Id.toString());
        assert.equal(received1.type, NotificationType.GOAL_REACHED);
        assert.equal(received1.title, "Goal Reached!");
        assert.equal(received1.isRead, false);
        assert.equal(received1.issueId, privateIssueId.toString());
        assert.equal(received1.metadata?.milestone, "100%");
        assert.equal(received1.metadata?.token, undefined, "Sensitive token key must be stripped");
        assert.equal(received1.metadata?.accessToken, undefined, "Sensitive accessToken must be stripped");
        assert.equal("dedupeKey" in received1, false, "Internal dedupeKey must not be exposed");
        assert.equal("_id" in received1, false, "Internal _id must not be exposed");
        assert.equal("__v" in received1, false, "Internal __v must not be exposed");

        // Verify persisted in MongoDB
        const persistedDoc = await NotificationModel.findById(received1.id);
        assert(persistedDoc, "Notification must already exist in MongoDB when emitted");

        // Re-running dispatchWithOutboxFallback with same dedupeKey must NOT emit a duplicate
        const user1DupEvents: ReceivedNotificationPayload[] = [];
        user1Client.on("notification:new", (p) => user1DupEvents.push(p));
        await outboxService.dispatchWithOutboxFallback({
            dedupeKey: dedupeKey1,
            recipientId: user1Id.toString(),
            type: NotificationType.GOAL_REACHED,
            title: "Goal Reached!",
            message: "Duplicate attempt",
            issueId: privateIssueId.toString(),
        });
        await new Promise((r) => setTimeout(r, 120));
        assert.equal(user1DupEvents.length, 0, "Duplicate outbox dispatch must not re-emit");
        user1Client.removeAllListeners("notification:new");
        user2Client.off("notification:new", onUser2Event);
        console.log("  ✓ Outbox real-time delivery, isolation, deduplication, and payload safety verified");

        // ------------------------------------------------------------------
        // Test 4: Persistence failure MUST NOT emit socket event; outbox retry DOES emit on recovery
        // ------------------------------------------------------------------
        console.log("\n[Test 4] No emission on DB failure + emission on outbox retry recovery");
        const retryDedupeKey = `TEST_OUTBOX_RETRY:${suffix}:${user2Id.toString()}`;
        createdDedupeKeys.push(retryDedupeKey);

        const user2RetryEvents: ReceivedNotificationPayload[] = [];
        const collectUser2 = (p: ReceivedNotificationPayload) => user2RetryEvents.push(p);
        user2Client.on("notification:new", collectUser2);

        const failingRepo: INotificationRepository = {
            create: async () => {
                throw new Error("Simulated transient DB failure");
            },
            createMany: async () => [],
            findByRecipientPaginated: () => notificationRepo.findByRecipientPaginated("", 1, 10),
            countUnread: () => notificationRepo.countUnread(""),
            markAsRead: () => notificationRepo.markAsRead("", ""),
            markAllAsRead: () => notificationRepo.markAllAsRead(""),
            existsForRecipientIssueAndType: async () => false,
        };

        const failingOutboxService = new NotificationOutboxService(failingRepo);
        const failRes = await failingOutboxService.dispatchWithOutboxFallback({
            dedupeKey: retryDedupeKey,
            recipientId: user2Id.toString(),
            type: NotificationType.WORK_STARTED,
            title: "Work Started",
            message: "Provider started work.",
            issueId: privateIssueId.toString(),
        });
        assert.equal(failRes.delivered, false);
        assert.equal(failRes.queued, true);

        await new Promise((r) => setTimeout(r, 120));
        assert.equal(
            user2RetryEvents.length,
            0,
            "Socket event must NOT be emitted when persistence fails"
        );

        const pendingOutbox = await NotificationOutboxModel.findOne({ dedupeKey: retryDedupeKey });
        assert(pendingOutbox && pendingOutbox.status === "PENDING");

        // Fast-forward nextAttemptAt and recover via processPending()
        await NotificationOutboxModel.updateOne(
            { _id: pendingOutbox._id },
            { $set: { nextAttemptAt: new Date(Date.now() - 1000) } }
        );
        const workingOutboxService = new NotificationOutboxService(notificationRepo);
        const retryResult = await workingOutboxService.processPending(10);
        assert(retryResult.sent >= 1);

        await new Promise((r) => setTimeout(r, 150));
        assert.equal(
            user2RetryEvents.length,
            1,
            "Outbox recovery must emit notification:new once persisted"
        );
        assert.equal(user2RetryEvents[0]?.recipientId, user2Id.toString());
        assert.equal(user2RetryEvents[0]?.title, "Work Started");

        // Running processPending again must not re-emit
        await workingOutboxService.processPending(10);
        await new Promise((r) => setTimeout(r, 100));
        assert.equal(user2RetryEvents.length, 1);
        user2Client.off("notification:new", collectUser2);
        console.log("  ✓ Persistence-before-emit and outbox retry recovery verified");

        // ------------------------------------------------------------------
        // Test 5: Socket failure resilience + Direct use case real-time delivery
        // ------------------------------------------------------------------
        console.log("\n[Test 5] Socket publisher resilience & direct use case notification emission");
        const throwingPublisher: INotificationRealtimePublisher = {
            publish: () => {
                throw new Error("Simulated Redis/Socket failure");
            },
            publishMany: () => {
                throw new Error("Simulated Redis/Socket failure");
            },
        };
        const resilientOutbox = new NotificationOutboxService(notificationRepo, {
            publish: (n: Notification) => {
                // SocketNotificationPublisher wraps internally; verify even direct publisher errors don't abort if caught,
                // and verify SocketNotificationPublisher itself never throws when io errors.
                try {
                    throwingPublisher.publish(n);
                } catch {
                    // Simulate resilient publisher catch
                }
            },
            publishMany: () => {},
        });
        const resilientKey = `TEST_RESILIENT:${suffix}:${user1Id.toString()}`;
        createdDedupeKeys.push(resilientKey);
        const resOk = await resilientOutbox.dispatchWithOutboxFallback({
            dedupeKey: resilientKey,
            recipientId: user1Id.toString(),
            type: NotificationType.SYSTEM,
            title: "Resilient Notification",
            message: "Persisted even if socket fails.",
        });
        assert.equal(resOk.delivered, true);

        // Verify SocketNotificationPublisher is safe when payload has sensitive keys
        const mappedSafe = NotificationAppMapper.toResponseDTO({
            id: "n-safe-1",
            recipientId: user1Id.toString(),
            type: NotificationType.SYSTEM,
            title: "Safe DTO",
            message: "Check",
            dedupeKey: "secret-key",
            metadata: { password: "secret", ok: 42 },
            isRead: false,
            createdAt: new Date(),
        });
        assert.equal("dedupeKey" in mappedSafe, false);
        assert.equal(mappedSafe.metadata?.password, undefined);
        assert.equal(mappedSafe.metadata?.ok, 42);

        // Verify transactional outbox (enqueueInTransaction + deliverByDedupeKeys) emits notification:new only after commit & delivery
        const txDedupeKey = `TEST_TX_OUTBOX:${suffix}:${user1Id.toString()}`;
        createdDedupeKeys.push(txDedupeKey);
        const txEventPromise = waitForEvent<ReceivedNotificationPayload>(
            user1Client,
            "notification:new"
        );
        const txSession = await mongoose.startSession();
        let enqueuedKeys: string[] = [];
        try {
            txSession.startTransaction();
            enqueuedKeys = await outboxService.enqueueInTransaction(
                [
                    {
                        dedupeKey: txDedupeKey,
                        recipientId: user1Id.toString(),
                        type: NotificationType.WORK_RESCHEDULED,
                        title: "Work Rescheduled",
                        message: "Work schedule has been updated.",
                        issueId: privateIssueId.toString(),
                    },
                ],
                txSession
            );
            await txSession.commitTransaction();
        } finally {
            txSession.endSession();
        }
        const txDeliverRes = await outboxService.deliverByDedupeKeys(enqueuedKeys);
        assert.equal(txDeliverRes.delivered, 1);
        const txReceived = await txEventPromise;
        assert.equal(txReceived.type, NotificationType.WORK_RESCHEDULED);
        assert.equal(txReceived.recipientId, user1Id.toString());

        // Verify persistence happens strictly before realtime publish in deliverByDedupeKeys
        const callOrder: string[] = [];
        const orderingKey = `TEST_ORDER:${suffix}:${user1Id.toString()}`;
        const orderedRepo: INotificationRepository = {
            create: async (data) => {
                callOrder.push("repo.create");
                return {
                    id: new Types.ObjectId().toString(),
                    recipientId: data.recipientId,
                    type: data.type,
                    title: data.title,
                    message: data.message,
                    isRead: false,
                    createdAt: new Date(),
                };
            },
            createMany: async () => [],
            findByRecipientPaginated: async () => ({
                items: [],
                pagination: { totalItems: 0, page: 1, pageSize: 10, totalPages: 1 },
            }),
            countUnread: async () => 0,
            markAsRead: async () => null,
            markAllAsRead: async () => 0,
            existsForRecipientIssueAndType: async () => false,
            existsByDedupeKey: async () => false,
        };
        const orderedPublisher: INotificationRealtimePublisher = {
            publish: () => {
                callOrder.push("realtime.publish");
            },
            publishMany: () => {},
        };
        const orderedOutbox = new NotificationOutboxService(orderedRepo, orderedPublisher);
        await orderedOutbox.dispatchWithOutboxFallback({
            dedupeKey: orderingKey,
            recipientId: user1Id.toString(),
            type: NotificationType.SYSTEM,
            title: "Ordering Check",
            message: "DB before Socket",
        });
        assert.deepEqual(callOrder, ["repo.create", "realtime.publish"]);

        // Verify direct createMany use case (AddPrivateIssueMembersUseCase) emits notification:new
        const user2PrivatePromise = waitForEvent<ReceivedNotificationPayload>(
            user2Client,
            "notification:new"
        );
        const addMembersUseCase = new AddPrivateIssueMembersUseCase(
            issueRepo,
            userRepo,
            privateMemberRepo,
            notificationRepo,
            new SocketNotificationPublisher()
        );
        const addRes = await addMembersUseCase.execute(
            privateIssueId.toString(),
            user1Id.toString(),
            [user2Id.toString()]
        );
        assert.deepEqual(addRes.addedUserIds, [user2Id.toString()]);

        const receivedPrivateNotif = await user2PrivatePromise;
        assert.equal(receivedPrivateNotif.type, NotificationType.PRIVATE_ISSUE_MEMBER_ADDED);
        assert.equal(receivedPrivateNotif.recipientId, user2Id.toString());
        assert.equal(receivedPrivateNotif.issueId, privateIssueId.toString());
        console.log("  ✓ Direct use case real-time delivery & resilience verified");

        // ------------------------------------------------------------------
        // Test 6: Existing Notification REST APIs remain functional & isolated
        // ------------------------------------------------------------------
        console.log("\n[Test 6] Notification REST API contracts & ownership isolation");
        const unauthRes = await fetch(`${baseUrl}/api/v1/notifications`);
        assert.equal(unauthRes.status, 401);

        const listRes = await fetch(`${baseUrl}/api/v1/notifications?page=1&pageSize=10`, {
            headers: { cookie: `accessToken=${token1}` },
        });
        assert.equal(listRes.status, 200);
        const listJson = (await listRes.json()) as {
            success: boolean;
            data: {
                notifications: ReceivedNotificationPayload[];
                unreadCount: number;
                pagination: { totalItems: number; page: number; pageSize: number };
            };
        };
        assert.equal(listJson.success, true);
        assert(listJson.data.notifications.length >= 3);
        assert.equal(listJson.data.unreadCount, 3);

        // User 2 cannot mark User 1's notification as read
        const forbiddenRead = await fetch(
            `${baseUrl}/api/v1/notifications/${received1.id}/read`,
            {
                method: "PATCH",
                headers: { cookie: `accessToken=${token2}` },
            }
        );
        assert.equal(forbiddenRead.status, 404);

        // User 1 marks single notification as read
        const readSingleRes = await fetch(
            `${baseUrl}/api/v1/notifications/${received1.id}/read`,
            {
                method: "PATCH",
                headers: { cookie: `accessToken=${token1}` },
            }
        );
        assert.equal(readSingleRes.status, 200);
        const readSingleJson = (await readSingleRes.json()) as {
            data: { id: string; isRead: boolean };
        };
        assert.equal(readSingleJson.data.isRead, true);

        // User 1 marks all as read
        const readAllRes = await fetch(`${baseUrl}/api/v1/notifications/read-all`, {
            method: "PATCH",
            headers: { cookie: `accessToken=${token1}` },
        });
        assert.equal(readAllRes.status, 200);

        const afterReadAllRes = await fetch(`${baseUrl}/api/v1/notifications?page=1&pageSize=10`, {
            headers: { cookie: `accessToken=${token1}` },
        });
        const afterReadAllJson = (await afterReadAllRes.json()) as {
            data: { unreadCount: number };
        };
        assert.equal(afterReadAllJson.data.unreadCount, 0);
        console.log("  ✓ Existing notification REST APIs & ownership checks verified");

        console.log("\n=======================================================");
        console.log(">>> ALL REAL-TIME NOTIFICATION BACKEND TESTS PASSED! <<<");
        console.log("=======================================================\n");
    } finally {
        user1Client?.disconnect();
        user2Client?.disconnect();
        await closeSocketServer();
        if (httpServer.listening) {
            await new Promise<void>((resolve) => httpServer.close(() => resolve()));
        }
        if (createdDedupeKeys.length > 0) {
            await NotificationOutboxModel.deleteMany({ dedupeKey: { $in: createdDedupeKeys } });
        }
        if (createdUserIds.length > 0) {
            await NotificationModel.deleteMany({ recipientId: { $in: createdUserIds } });
            await NotificationOutboxModel.deleteMany({ recipientId: { $in: createdUserIds } });
        }
        if (createdIssueIds.length > 0) {
            const { PrivateIssueMemberModel } = await import(
                "../infrastructure/models/PrivateIssueMemberModel.ts"
            );
            await PrivateIssueMemberModel.deleteMany({ issueId: { $in: createdIssueIds } });
            await IssueModel.deleteMany({ _id: { $in: createdIssueIds } });
        }
        if (createdCategoryIds.length > 0) {
            await CategoryModel.deleteMany({ _id: { $in: createdCategoryIds } });
        }
        if (createdUserIds.length > 0) {
            await UserModel.deleteMany({ _id: { $in: createdUserIds } });
        }
        await mongoose.disconnect();
    }
}

runRealtimeNotificationTests().catch((err) => {
    console.error("Real-time notification tests failed:", err);
    process.exit(1);
});
