import assert from "node:assert/strict";
import http from "node:http";
import path from "node:path";
import mongoose, { Types } from "mongoose";
import dotenv from "dotenv";
import { io as ioClient } from "socket.io-client";

dotenv.config({ path: path.resolve(process.cwd(), "backend/.env") });
dotenv.config();

import app from "../app.ts";
import { initSocketServer } from "../infrastructure/socket/socketServer.ts";
import JwtService from "../infrastructure/services/JwtService.ts";
import { IssueStatus } from "../domain/enums/IssueStatus.ts";
import { ExecutionStatus } from "../domain/enums/ExecutionStatus.ts";
import { IssueVisibility } from "../domain/enums/IssueVisibility.ts";
import { ProviderType } from "../domain/enums/ProviderType.ts";
import { ProposalStatus } from "../domain/enums/ProposalStatus.ts";
import { ProposalFundingType } from "../domain/enums/ProposalFundingType.ts";
import { NgoParticipationMode } from "../domain/enums/NgoParticipationMode.ts";
import { Role } from "../domain/enums/Role.ts";
import { AuthProvider } from "../domain/enums/AuthProvider.ts";
import { AccountStatus } from "../domain/enums/AccountStatus.ts";

import { CategoryModel } from "../infrastructure/models/CategoryModel.ts";
import { UserModel } from "../infrastructure/models/UserModel.ts";
import { IssueModel } from "../infrastructure/models/IssueModel.ts";
import { ProposalModel } from "../infrastructure/models/ProposalModel.ts";
import { CommunityActivityRegistrationModel } from "../infrastructure/models/CommunityActivityRegistrationModel.ts";
import { CommunityChatRoomModel } from "../infrastructure/models/CommunityChatRoomModel.ts";
import { CommunityChatMessageModel } from "../infrastructure/models/CommunityChatMessageModel.ts";

import { UserRepository } from "../infrastructure/repositories/UserRepository.ts";
import { IssueRepository } from "../infrastructure/repositories/IssueRepository.ts";
import { ProposalRepository } from "../infrastructure/repositories/ProposalRepository.ts";
import { ProviderWalletRepository } from "../infrastructure/repositories/ProviderWalletRepository.ts";
import { CommunityActivityRegistrationRepository } from "../infrastructure/repositories/CommunityActivityRegistrationRepository.ts";
import { CommunityChatRoomRepository } from "../infrastructure/repositories/CommunityChatRoomRepository.ts";
import { CommunityChatMessageRepository } from "../infrastructure/repositories/CommunityChatMessageRepository.ts";
import { ProviderWalletTransactionModel } from "../infrastructure/models/ProviderWalletTransactionModel.ts";
import { NotificationOutboxModel } from "../infrastructure/models/NotificationOutboxModel.ts";
import { NotificationModel } from "../infrastructure/models/NotificationModel.ts";

import { AuthorizeCommunityChatAccessUseCase } from "../application/use-cases/chat/AuthorizeCommunityChatAccessUseCase.ts";
import { GetCommunityChatRoomUseCase } from "../application/use-cases/chat/GetCommunityChatRoomUseCase.ts";
import { GetCommunityChatMessagesUseCase } from "../application/use-cases/chat/GetCommunityChatMessagesUseCase.ts";
import { SendCommunityChatMessageUseCase } from "../application/use-cases/chat/SendCommunityChatMessageUseCase.ts";
import { ArchiveCommunityChatUseCase } from "../application/use-cases/chat/ArchiveCommunityChatUseCase.ts";
import { ReviewIssueCompletionUseCase } from "../application/use-cases/issue/ReviewIssueCompletionUseCase.ts";
import { NotificationRepository } from "../infrastructure/repositories/NotificationRepository.ts";
import ApiError from "../shared/utils/apiError.ts";
import { resolveSafeTestMongoUri } from "./helpers/janFixFundsTestHelper.ts";

async function runCommunityChatTests() {
    console.log("=== JanFix Community Live Chat Integration & Socket.IO Test Suite ===");

    const mongoUri = resolveSafeTestMongoUri();

    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });
    await Promise.all([
        CategoryModel.init(),
        UserModel.init(),
        IssueModel.init(),
        ProposalModel.init(),
        CommunityActivityRegistrationModel.init(),
        CommunityChatRoomModel.init(),
        CommunityChatMessageModel.init(),
    ]);

    const userRepo = new UserRepository();
    const issueRepo = new IssueRepository();
    const proposalRepo = new ProposalRepository();
    const regRepo = new CommunityActivityRegistrationRepository();
    const roomRepo = new CommunityChatRoomRepository();
    const msgRepo = new CommunityChatMessageRepository();

    const authorizeChat = new AuthorizeCommunityChatAccessUseCase(
        userRepo,
        issueRepo,
        proposalRepo,
        regRepo,
        roomRepo
    );
    const getRoomUseCase = new GetCommunityChatRoomUseCase(authorizeChat, roomRepo, regRepo);
    const getMessagesUseCase = new GetCommunityChatMessagesUseCase(authorizeChat, roomRepo, msgRepo);
    const sendMessageUseCase = new SendCommunityChatMessageUseCase(authorizeChat, roomRepo, msgRepo);
    const archiveChatUseCase = new ArchiveCommunityChatUseCase(roomRepo);

    const jwtService = new JwtService();

    const createdCategoryIds: Types.ObjectId[] = [];
    const createdUserIds: Types.ObjectId[] = [];
    const createdIssueIds: Types.ObjectId[] = [];
    const createdProposalIds: Types.ObjectId[] = [];

    const httpServer = http.createServer(app);
    const io = initSocketServer(httpServer);
    await new Promise<void>((resolve) => httpServer.listen(0, resolve));
    const port = (httpServer.address() as { port: number }).port;
    const baseUrl = `http://localhost:${port}`;

    try {
        const category = await CategoryModel.create({
            name: `Chat Test Category ${Date.now()}`,
            description: "Test category",
            isActive: true,
        });
        createdCategoryIds.push(category._id);

        const user1Id = new Types.ObjectId();
        const user2Id = new Types.ObjectId();
        const unregisteredUserId = new Types.ObjectId();
        const blockedUserId = new Types.ObjectId();
        const ngoId = new Types.ObjectId();

        await UserModel.create([
            {
                _id: user1Id,
                fullName: "Chat Volunteer One",
                email: `chat_u1_${Date.now()}@test.org`,
                password: "hashedpassword",
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
                activeMode: "USER",
                isVerified: true,
                roles: [Role.USER],
            },
            {
                _id: user2Id,
                fullName: "Chat Volunteer Two",
                email: `chat_u2_${Date.now()}@test.org`,
                password: "hashedpassword",
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
                activeMode: "USER",
                isVerified: true,
                roles: [Role.USER],
            },
            {
                _id: unregisteredUserId,
                fullName: "Unregistered User",
                email: `chat_unreg_${Date.now()}@test.org`,
                password: "hashedpassword",
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
                activeMode: "USER",
                isVerified: true,
                roles: [Role.USER],
            },
            {
                _id: blockedUserId,
                fullName: "Blocked User",
                email: `chat_blocked_${Date.now()}@test.org`,
                password: "hashedpassword",
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.BLOCKED,
                activeMode: "USER",
                isVerified: true,
                roles: [Role.USER],
            },
            {
                _id: ngoId,
                fullName: "Test NGO",
                email: `chat_ngo_${Date.now()}@test.org`,
                password: "hashedpassword",
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
                activeMode: "SERVICE_PROVIDER",
                isVerified: true,
                roles: [Role.SERVICE_PROVIDER],
            },
        ]);
        createdUserIds.push(user1Id, user2Id, unregisteredUserId, blockedUserId, ngoId);

        const issueId = new Types.ObjectId();
        const proposalId = new Types.ObjectId();

        await ProposalModel.create({
            _id: proposalId,
            issueId,
            providerId: ngoId,
            providerType: ProviderType.NGO,
            status: ProposalStatus.SELECTED,
            fundingType: ProposalFundingType.COMMUNITY_FUNDING,
            issueSnapshot: { title: "Chat Activity", description: "Test" },
            estimatedTeamSize: 5,
            estimatedDurationHours: 4,
            budgetItems: [{ heading: "Supplies", amountPaise: 10000 }],
            totalBudgetPaise: 10000,
            executionRoadmap: [
                { heading: "Step 1", description: "Work", startTime: "09:00", endTime: "12:00", order: 1 },
            ],
            ngoDetails: {
                requiresFunding: true,
                participationMode: NgoParticipationMode.OPEN_COMMUNITY,
                expectedParticipants: 10,
                requiresCommunityChat: true,
            },
            submittedAt: new Date(),
        });
        createdProposalIds.push(proposalId);

        await IssueModel.create({
            _id: issueId,
            createdBy: user1Id,
            title: "Riverbank Cleanup Drive",
            description: "Community cleanup with live chat",
            category: category._id,
            visibility: IssueVisibility.PUBLIC,
            location: {
                address: "Riverfront Park",
                coordinates: { latitude: 12.9716, longitude: 77.5946 },
            },
            status: IssueStatus.FUNDRAISING,
            selectedProposalId: proposalId,
            isCommunityIssue: true,
            communityParticipantCount: 2,
        });
        createdIssueIds.push(issueId);

        await CommunityActivityRegistrationModel.create([
            { issueId, userId: user1Id, registeredAt: new Date() },
            { issueId, userId: user2Id, registeredAt: new Date() },
        ]);

        // 1. Authorization Tests
        console.log("\n[Test 1] Authorization rules (FUNDRAISING, PLANNED, ONGOING allowed; unregistered/blocked rejected)");
        const authOk = await authorizeChat.execute(issueId.toString(), user1Id.toString(), "JOIN_ROOM");
        assert.equal(authOk.issue.title, "Riverbank Cleanup Drive");

        await assert.rejects(
            () => authorizeChat.execute(issueId.toString(), unregisteredUserId.toString(), "JOIN_ROOM"),
            (err: unknown) => err instanceof ApiError && err.statusCode === 403
        );
        await assert.rejects(
            () => authorizeChat.execute(issueId.toString(), blockedUserId.toString(), "JOIN_ROOM"),
            (err: unknown) => err instanceof ApiError && err.statusCode === 403
        );

        // PLANNED & ONGOING allowed
        await IssueModel.updateOne({ _id: issueId }, { $set: { status: IssueStatus.PLANNED } });
        await authorizeChat.execute(issueId.toString(), user1Id.toString(), "SEND_MESSAGE");

        await IssueModel.updateOne({ _id: issueId }, { $set: { status: IssueStatus.ONGOING } });
        await authorizeChat.execute(issueId.toString(), user1Id.toString(), "SEND_MESSAGE");
        console.log("  ✓ Authorization rules passed");

        // 2. Concurrent Room Creation & Message Idempotency + Pagination
        console.log("\n[Test 2] Concurrent room creation, idempotency, and cursor pagination");
        const [roomA, roomB] = await Promise.all([
            getRoomUseCase.execute(issueId.toString(), user1Id.toString()),
            getRoomUseCase.execute(issueId.toString(), user2Id.toString()),
        ]);
        assert.equal(roomA.roomId, roomB.roomId, "Concurrent room creation must return the same room");

        const send1 = await sendMessageUseCase.execute({
            issueId: issueId.toString(),
            userId: user1Id.toString(),
            message: "Hello volunteers!",
            clientMessageId: "cid-1",
        });
        assert.equal(send1.isDuplicate, false);

        const send1Dup = await sendMessageUseCase.execute({
            issueId: issueId.toString(),
            userId: user1Id.toString(),
            message: "Hello volunteers!",
            clientMessageId: "cid-1",
        });
        assert.equal(send1Dup.isDuplicate, true);
        assert.equal(send1Dup.message.id, send1.message.id);

        await sendMessageUseCase.execute({
            issueId: issueId.toString(),
            userId: user2Id.toString(),
            message: "Second message",
            clientMessageId: "cid-2",
        });

        const page1 = await getMessagesUseCase.execute(issueId.toString(), user1Id.toString(), { limit: 1 });
        assert.equal(page1.messages.length, 1);
        assert.equal(page1.hasMore, true);
        assert(page1.nextCursor);

        const page2 = await getMessagesUseCase.execute(issueId.toString(), user1Id.toString(), {
            limit: 1,
            beforeCreatedAt: page1.nextCursor.beforeCreatedAt,
            beforeId: page1.nextCursor.beforeId,
        });
        assert.equal(page2.messages.length, 1);
        assert.equal(page2.messages[0]?.message, "Hello volunteers!");
        console.log("  ✓ Room uniqueness, deduplication, and cursor pagination passed");

        // 3. Socket.IO Real-time Auth, Join, Broadcast, and Completion Rejection
        console.log("\n[Test 3] Socket.IO handshake auth, join, real-time broadcast, and completion archival");
        const token1 = jwtService.generateAccessToken(user1Id.toString(), [Role.USER], "USER");
        const token2 = jwtService.generateAccessToken(user2Id.toString(), [Role.USER], "USER");

        // Missing token rejected
        await assert.rejects(
            () =>
                new Promise<void>((resolve, reject) => {
                    const badClient = ioClient(baseUrl, { transports: ["websocket"] });
                    badClient.on("connect", () => {
                        badClient.disconnect();
                        reject(new Error("Should not connect without token"));
                    });
                    badClient.on("connect_error", () => {
                        badClient.disconnect();
                        resolve();
                    });
                }).then(() => {
                    throw new Error("Rejected as expected");
                }),
            /Rejected as expected/
        );

        const client1 = ioClient(baseUrl, {
            transports: ["websocket"],
            extraHeaders: { cookie: `accessToken=${token1}` },
        });
        const client2 = ioClient(baseUrl, {
            transports: ["websocket"],
            extraHeaders: { cookie: `accessToken=${token2}` },
        });

        await Promise.all([
            new Promise<void>((res) => client1.on("connect", res)),
            new Promise<void>((res) => client2.on("connect", res)),
        ]);

        const join1 = await new Promise<{ ok: boolean }>((res) =>
            client1.emit("activity:join", { issueId: issueId.toString() }, res)
        );
        const join2 = await new Promise<{ ok: boolean }>((res) =>
            client2.emit("activity:join", { issueId: issueId.toString() }, res)
        );
        assert.equal(join1.ok, true);
        assert.equal(join2.ok, true);

        const receivedByClient2 = new Promise<{ message: string; senderId: string }>((res) =>
            client2.once("message:new", res)
        );

        const ack = await new Promise<{ ok: boolean }>((res) =>
            client1.emit(
                "message:send",
                { issueId: issueId.toString(), message: "Live socket hello!", clientMessageId: "cid-socket-1" },
                res
            )
        );
        assert.equal(ack.ok, true);

        const broadcastMsg = await receivedByClient2;
        assert.equal(broadcastMsg.message, "Live socket hello!");
        assert.equal(broadcastMsg.senderId, user1Id.toString());

        // Complete issue & archive room
        await IssueModel.updateOne({ _id: issueId }, { $set: { status: IssueStatus.COMPLETED } });
        const archived = await archiveChatUseCase.execute(issueId.toString());
        assert.equal(archived?.status, "ARCHIVED");
        const firstArchivedAt = archived?.archivedAt?.getTime();

        // Repeated archival must not reset archivedAt
        const archivedAgain = await archiveChatUseCase.execute(issueId.toString(), new Date(Date.now() + 10000));
        assert.equal(archivedAgain?.archivedAt?.getTime(), firstArchivedAt);

        // Connected socket cannot send after completion
        const blockedSend = await new Promise<{ ok: boolean }>((res) =>
            client1.emit(
                "message:send",
                { issueId: issueId.toString(), message: "After completion", clientMessageId: "cid-after" },
                res
            )
        );
        assert.equal(blockedSend.ok, false);

        client1.disconnect();
        client2.disconnect();
        console.log("  ✓ Socket.IO auth, broadcast, archival, and post-completion rejection passed");

        // 4. NGO_OWN_FUNDING lifecycle: PLANNED -> WORK_STARTED reconnect -> RESOLVED read-only history & room archival
        console.log("\n[Test 4] NGO_OWN_FUNDING chat across PLANNED, WORK_STARTED reconnect, unregistered block, and RESOLVED read-only");
        const adminChatId = new Types.ObjectId();
        await UserModel.create({
            _id: adminChatId,
            fullName: "Chat Admin",
            email: `chat_admin_${Date.now()}@test.org`,
            password: "hashedpassword",
            authProvider: AuthProvider.LOCAL,
            accountStatus: AccountStatus.ACTIVE,
            activeMode: "USER",
            isVerified: true,
            roles: [Role.ADMIN],
        });
        createdUserIds.push(adminChatId);

        const ngoIssueId = new Types.ObjectId();
        const ngoPropId = new Types.ObjectId();
        await ProposalModel.create({
            _id: ngoPropId,
            issueId: ngoIssueId,
            providerId: ngoId,
            providerType: ProviderType.NGO,
            status: ProposalStatus.SELECTED,
            fundingType: ProposalFundingType.NGO_OWN_FUNDING,
            issueSnapshot: { title: "NGO Community Chat Drive", description: "Self-funded chat test" },
            estimatedTeamSize: 4,
            estimatedDurationHours: 4,
            budgetItems: [],
            totalBudgetPaise: 0,
            executionRoadmap: [
                { heading: "Step 1", description: "Execute", startTime: "09:00", endTime: "12:00", order: 0 },
            ],
            ngoDetails: {
                requiresFunding: false,
                participationMode: NgoParticipationMode.OPEN_COMMUNITY,
                expectedParticipants: 10,
                requiresCommunityChat: true,
            },
            submittedAt: new Date(),
        });
        createdProposalIds.push(ngoPropId);

        await IssueModel.create({
            _id: ngoIssueId,
            createdBy: user1Id,
            title: "NGO Community Chat Drive",
            description: "Own-funded live chat lifecycle test",
            category: category._id,
            visibility: IssueVisibility.PUBLIC,
            location: {
                address: "Central Park",
                coordinates: { latitude: 12.9716, longitude: 77.5946 },
            },
            status: IssueStatus.PLANNED,
            selectedProposalId: ngoPropId,
            fundingSnapshot: {
                fundingType: ProposalFundingType.NGO_OWN_FUNDING,
                providerBudgetPaise: 0,
                platformFeeRatePercent: 5,
                platformFeePaise: 0,
                fundingTargetPaise: 0,
                amountRaisedPaise: 0,
                selectedProposalId: ngoPropId,
                selectedAt: new Date(),
            },
            executionDetails: {
                plannedAt: new Date(),
                executionStatus: ExecutionStatus.UPCOMING,
            },
            isCommunityIssue: true,
            communityParticipantCount: 1,
        });
        createdIssueIds.push(ngoIssueId);

        await CommunityActivityRegistrationModel.create({
            issueId: ngoIssueId,
            userId: user1Id,
            registeredAt: new Date(),
        });

        // 4a. Registered user joins & chats while PLANNED; unregistered user rejected
        const ngoClient1 = ioClient(baseUrl, {
            transports: ["websocket"],
            extraHeaders: { cookie: `accessToken=${token1}` },
        });
        const unregToken = jwtService.generateAccessToken(unregisteredUserId.toString(), [Role.USER], "USER");
        const unregClient = ioClient(baseUrl, {
            transports: ["websocket"],
            extraHeaders: { cookie: `accessToken=${unregToken}` },
        });
        await Promise.all([
            new Promise<void>((res) => ngoClient1.on("connect", res)),
            new Promise<void>((res) => unregClient.on("connect", res)),
        ]);

        const ngoJoinPlanned = await new Promise<{ ok: boolean }>((res) =>
            ngoClient1.emit("activity:join", { issueId: ngoIssueId.toString() }, res)
        );
        assert.equal(ngoJoinPlanned.ok, true, "Registered user must join chat in PLANNED");

        const unregJoinPlanned = await new Promise<{ ok: boolean }>((res) =>
            unregClient.emit("activity:join", { issueId: ngoIssueId.toString() }, res)
        );
        assert.equal(unregJoinPlanned.ok, false, "Unregistered user must be blocked from PLANNED chat");

        const plannedMsgAck = await new Promise<{ ok: boolean }>((res) =>
            ngoClient1.emit(
                "message:send",
                { issueId: ngoIssueId.toString(), message: "Planned coordination msg", clientMessageId: "ngo-planned-1" },
                res
            )
        );
        assert.equal(plannedMsgAck.ok, true);
        ngoClient1.disconnect();

        // 4b. WORK_STARTED -> previously registered participant reconnects without new registration and keeps chatting
        const workStartedAt = new Date();
        await IssueModel.updateOne(
            { _id: ngoIssueId },
            {
                $set: {
                    "executionDetails.executionStatus": ExecutionStatus.ONGOING,
                    "executionDetails.actualStartedAt": workStartedAt,
                    "executionDetails.actualStartedBy": ngoId,
                },
            }
        );

        const ngoClientReconnect = ioClient(baseUrl, {
            transports: ["websocket"],
            extraHeaders: { cookie: `accessToken=${token1}` },
        });
        await new Promise<void>((res) => ngoClientReconnect.on("connect", res));
        const rejoinAfterWorkStarted = await new Promise<{ ok: boolean }>((res) =>
            ngoClientReconnect.emit("activity:join", { issueId: ngoIssueId.toString() }, res)
        );
        assert.equal(rejoinAfterWorkStarted.ok, true, "Registered user must reconnect after WORK_STARTED without re-registering");

        const ongoingMsgAck = await new Promise<{ ok: boolean }>((res) =>
            ngoClientReconnect.emit(
                "message:send",
                { issueId: ngoIssueId.toString(), message: "Ongoing work update", clientMessageId: "ngo-ongoing-1" },
                res
            )
        );
        assert.equal(ongoingMsgAck.ok, true);

        const unregOngoingJoin = await new Promise<{ ok: boolean }>((res) =>
            unregClient.emit("activity:join", { issueId: ngoIssueId.toString() }, res)
        );
        assert.equal(unregOngoingJoin.ok, false);

        // 4c. Completion approval -> RESOLVED archives chat room; history accessible, new joins & messages rejected
        await IssueModel.updateOne(
            { _id: ngoIssueId },
            {
                $set: {
                    "executionDetails.completionStatus": "PENDING",
                    "executionDetails.completionSubmittedAt": new Date(),
                    "executionDetails.completionDescription": "Done",
                    "executionDetails.completionProofs": [
                        {
                            key: "issues/ngo-chat-done.jpg",
                            originalName: "done.jpg",
                            mimeType: "image/jpeg",
                            size: 1000,
                            url: "https://example.com/done.jpg",
                        },
                    ],
                },
            }
        );
        const reviewCompletionUseCase = new ReviewIssueCompletionUseCase(
            issueRepo,
            proposalRepo,
            new ProviderWalletRepository(),
            new NotificationRepository(),
            userRepo
        );
        const resolvedNgoIssue = await reviewCompletionUseCase.execute({
            issueId: ngoIssueId.toString(),
            adminUserId: adminChatId.toString(),
            decision: "APPROVE",
        });
        assert.equal(resolvedNgoIssue.status, IssueStatus.RESOLVED);

        const archivedRoomDoc = await CommunityChatRoomModel.findOne({ issueId: ngoIssueId }).lean();
        assert.equal(archivedRoomDoc?.status, "ARCHIVED", "Completion approval must archive community chat room");

        // History read via use case + REST works for registered user, rejected for unregistered
        const resolvedRoomRead = await getRoomUseCase.execute(ngoIssueId.toString(), user1Id.toString(), "READ_HISTORY");
        assert.equal(resolvedRoomRead.roomStatus, "ARCHIVED");
        const resolvedHistory = await getMessagesUseCase.execute(ngoIssueId.toString(), user1Id.toString(), {});
        assert.equal(resolvedHistory.messages.length, 2, "Previous chat messages must remain readable after RESOLVED");
        await assert.rejects(
            () => getMessagesUseCase.execute(ngoIssueId.toString(), unregisteredUserId.toString(), {}),
            (err: unknown) => err instanceof ApiError && err.statusCode === 403
        );

        // Sending & joining rejected on RESOLVED
        const blockedAfterResolvedSend = await new Promise<{ ok: boolean }>((res) =>
            ngoClientReconnect.emit(
                "message:send",
                { issueId: ngoIssueId.toString(), message: "Should fail", clientMessageId: "ngo-resolved-fail" },
                res
            )
        );
        assert.equal(blockedAfterResolvedSend.ok, false);
        const blockedAfterResolvedJoin = await new Promise<{ ok: boolean }>((res) =>
            ngoClientReconnect.emit("activity:join", { issueId: ngoIssueId.toString() }, res)
        );
        assert.equal(blockedAfterResolvedJoin.ok, false);

        ngoClientReconnect.disconnect();
        unregClient.disconnect();
        console.log("  ✓ NGO_OWN_FUNDING chat PLANNED -> WORK_STARTED reconnect -> RESOLVED read-only history verified");

        console.log("\n=======================================================");
        console.log(">>> ALL COMMUNITY LIVE CHAT TESTS PASSED! <<<");
        console.log("=======================================================\n");
    } finally {
        io.close();
        httpServer.close();
        await CommunityChatMessageModel.deleteMany({ issueId: { $in: createdIssueIds } });
        await CommunityChatRoomModel.deleteMany({ issueId: { $in: createdIssueIds } });
        await CommunityActivityRegistrationModel.deleteMany({ issueId: { $in: createdIssueIds } });
        await ProviderWalletTransactionModel.deleteMany({ issueId: { $in: createdIssueIds } });
        await NotificationOutboxModel.deleteMany({ issueId: { $in: createdIssueIds } });
        await NotificationModel.deleteMany({ issueId: { $in: createdIssueIds } });
        if (createdProposalIds.length > 0) {
            await ProposalModel.deleteMany({ _id: { $in: createdProposalIds } });
        }
        if (createdIssueIds.length > 0) {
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

runCommunityChatTests().catch((err) => {
    console.error("Community chat tests failed:", err);
    process.exit(1);
});
