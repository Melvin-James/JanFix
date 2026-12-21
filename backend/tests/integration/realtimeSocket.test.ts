import http from "node:http";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { Types } from "mongoose";
import { io as ioClient, type Socket as ClientSocket } from "socket.io-client";
import {
  connectTestDatabase,
  disconnectTestDatabase,
  deleteTestOwnedDocuments,
} from "../setup/mongoTestHarness.ts";
import app from "../../src/app.ts";
import { initSocketServer, closeSocketServer } from "../../src/infrastructure/socket/socketServer.ts";
import { SocketNotificationPublisher } from "../../src/infrastructure/socket/SocketNotificationPublisher.ts";
import JwtService from "../../src/infrastructure/services/JwtService.ts";
import { UserModel } from "../../src/infrastructure/models/UserModel.ts";
import { CategoryModel } from "../../src/infrastructure/models/CategoryModel.ts";
import { IssueModel } from "../../src/infrastructure/models/IssueModel.ts";
import { ProposalModel } from "../../src/infrastructure/models/ProposalModel.ts";
import { CommunityActivityRegistrationModel } from "../../src/infrastructure/models/CommunityActivityRegistrationModel.ts";
import { CommunityChatRoomModel } from "../../src/infrastructure/models/CommunityChatRoomModel.ts";
import { CommunityChatMessageModel } from "../../src/infrastructure/models/CommunityChatMessageModel.ts";
import { Role } from "../../src/domain/enums/Role.ts";
import { AuthProvider } from "../../src/domain/enums/AuthProvider.ts";
import { AccountStatus } from "../../src/domain/enums/AccountStatus.ts";
import { IssueStatus } from "../../src/domain/enums/IssueStatus.ts";
import { IssueVisibility } from "../../src/domain/enums/IssueVisibility.ts";
import { ProviderType } from "../../src/domain/enums/ProviderType.ts";
import { ProposalFundingType } from "../../src/domain/enums/ProposalFundingType.ts";
import { ProposalStatus } from "../../src/domain/enums/ProposalStatus.ts";
import { NgoParticipationMode } from "../../src/domain/enums/NgoParticipationMode.ts";
import { NotificationType } from "../../src/domain/enums/NotificationType.ts";

function connectSocket(baseUrl: string, accessToken?: string): Promise<ClientSocket> {
  return new Promise((resolve, reject) => {
    const client = ioClient(baseUrl, {
      transports: ["websocket"],
      reconnection: false,
      ...(accessToken ? { extraHeaders: { cookie: `accessToken=${accessToken}` } } : {}),
    });
    const timer = setTimeout(() => {
      client.disconnect();
      reject(new Error("Socket connect timeout"));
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

describe("Real-Time Socket.IO Server Integration", () => {
  let httpServer: http.Server;
  let baseUrl: string;
  const jwtService = new JwtService();

  const userIds: string[] = [];
  const categoryIds: string[] = [];
  const issueIds: string[] = [];
  const proposalIds: string[] = [];

  beforeAll(async () => {
    await connectTestDatabase();
    await Promise.all([
      UserModel.init(),
      CategoryModel.init(),
      IssueModel.init(),
      ProposalModel.init(),
      CommunityActivityRegistrationModel.init(),
      CommunityChatRoomModel.init(),
      CommunityChatMessageModel.init(),
    ]);

    httpServer = http.createServer(app);
    initSocketServer(httpServer);
    await new Promise<void>((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
    const addr = httpServer.address();
    if (!addr || typeof addr === "string") {
      throw new Error("Failed to bind ephemeral HTTP server");
    }
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterEach(async () => {
    if (issueIds.length > 0) {
      const objIds = issueIds.map((id) => new Types.ObjectId(id));
      await CommunityChatMessageModel.deleteMany({ issueId: { $in: objIds } });
      await CommunityChatRoomModel.deleteMany({ issueId: { $in: objIds } });
      await CommunityActivityRegistrationModel.deleteMany({ issueId: { $in: objIds } });
    }
    await deleteTestOwnedDocuments([
      { model: ProposalModel, ids: proposalIds },
      { model: IssueModel, ids: issueIds },
      { model: CategoryModel, ids: categoryIds },
      { model: UserModel, ids: userIds },
    ]);
  });

  afterAll(async () => {
    await closeSocketServer();
    if (httpServer.listening) {
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    }
    await disconnectTestDatabase();
  });

  it("rejects unauthenticated, invalid-token, and blocked-account socket handshakes", async () => {
    await expect(connectSocket(baseUrl)).rejects.toThrow("UNAUTHORIZED");
    await expect(connectSocket(baseUrl, "invalid.jwt.token")).rejects.toThrow(
      "INVALID_OR_EXPIRED_TOKEN"
    );

    const ts = Date.now();
    const blocked = await UserModel.create({
      fullName: "Blocked Socket User",
      email: `sock.blocked.${ts}@janfix.test`,
      password: "hash",
      roles: [Role.USER],
      activeMode: "USER",
      isVerified: true,
      authProvider: AuthProvider.LOCAL,
      accountStatus: AccountStatus.BLOCKED,
    });
    userIds.push(blocked._id.toString());

    const blockedToken = jwtService.generateAccessToken(blocked._id.toString(), [Role.USER], "USER");
    await expect(connectSocket(baseUrl, blockedToken)).rejects.toThrow("ACCOUNT_BLOCKED");
  });

  it("delivers user-room notifications and enforces community chat room auth, broadcast & idempotency", async () => {
    const ts = Date.now();
    const cat = await CategoryModel.create({
      name: `SocketCat_${ts}`,
      description: "Chat & notifications",
      isActive: true,
    });
    categoryIds.push(cat._id.toString());

    const [u1, u2, outsider] = await UserModel.insertMany([
      {
        fullName: "Volunteer One",
        email: `sock.u1.${ts}@janfix.test`,
        password: "hash",
        roles: [Role.USER],
        activeMode: "USER",
        isVerified: true,
        authProvider: AuthProvider.LOCAL,
        accountStatus: AccountStatus.ACTIVE,
      },
      {
        fullName: "Volunteer Two",
        email: `sock.u2.${ts}@janfix.test`,
        password: "hash",
        roles: [Role.USER],
        activeMode: "USER",
        isVerified: true,
        authProvider: AuthProvider.LOCAL,
        accountStatus: AccountStatus.ACTIVE,
      },
      {
        fullName: "Outsider",
        email: `sock.out.${ts}@janfix.test`,
        password: "hash",
        roles: [Role.USER],
        activeMode: "USER",
        isVerified: true,
        authProvider: AuthProvider.LOCAL,
        accountStatus: AccountStatus.ACTIVE,
      },
    ]);
    userIds.push(u1!._id.toString(), u2!._id.toString(), outsider!._id.toString());

    const issue = await IssueModel.create({
      createdBy: u1!._id,
      title: `Park Cleanup ${ts}`,
      description: "Community park cleanup",
      category: cat._id,
      images: [],
      visibility: IssueVisibility.PUBLIC,
      location: { address: "Subhash Park", coordinates: { latitude: 9.97, longitude: 76.28 } },
      status: IssueStatus.FUNDRAISING,
      isCommunityIssue: true,
      permissionReview: {
        authorityName: "Corporation",
        document: {
          key: "k.pdf",
          url: "https://s3/k.pdf",
          originalName: "k.pdf",
          mimeType: "application/pdf",
          size: 500,
        },
        submittedAt: new Date(),
        status: "APPROVED",
      },
    });
    issueIds.push(issue._id.toString());

    const proposal = await ProposalModel.create({
      issueId: issue._id,
      providerId: new Types.ObjectId(),
      providerType: ProviderType.NGO,
      fundingType: ProposalFundingType.COMMUNITY_FUNDING,
      issueSnapshot: {
        title: issue.title,
        description: issue.description,
      },
      estimatedTeamSize: 5,
      estimatedDurationHours: 4,
      budgetItems: [{ heading: "Gloves", amountPaise: 5000 }],
      totalBudgetPaise: 5000,
      executionRoadmap: [
        { heading: "Clean", description: "Sweep", startTime: "09:00", endTime: "13:00", order: 0 },
      ],
      ngoDetails: {
        requiresFunding: true,
        participationMode: NgoParticipationMode.OPEN_COMMUNITY,
        expectedParticipants: 20,
        requiresCommunityChat: true,
      },
      status: ProposalStatus.SELECTED,
    });
    proposalIds.push(proposal._id.toString());
    await IssueModel.updateOne({ _id: issue._id }, { $set: { selectedProposalId: proposal._id } });

    await CommunityChatRoomModel.create({
      issueId: issue._id,
      status: "ACTIVE",
    });

    await CommunityActivityRegistrationModel.insertMany([
      {
        issueId: issue._id,
        userId: u1!._id,
        proposalId: proposal._id,
        registeredAt: new Date(),
      },
      {
        issueId: issue._id,
        userId: u2!._id,
        proposalId: proposal._id,
        registeredAt: new Date(),
      },
    ]);

    const t1 = jwtService.generateAccessToken(u1!._id.toString(), [Role.USER], "USER");
    const t2 = jwtService.generateAccessToken(u2!._id.toString(), [Role.USER], "USER");
    const tOut = jwtService.generateAccessToken(outsider!._id.toString(), [Role.USER], "USER");
    const tProviderMode = jwtService.generateAccessToken(
      u1!._id.toString(),
      [Role.USER, Role.SERVICE_PROVIDER],
      "SERVICE_PROVIDER"
    );

    const client1 = await connectSocket(baseUrl, t1);
    const client2 = await connectSocket(baseUrl, t2);
    const clientOut = await connectSocket(baseUrl, tOut);
    const clientProv = await connectSocket(baseUrl, tProviderMode);

    try {
      // 1. User notification delivery only reaches intended user's server-assigned room
      const notifPromise = new Promise<{ title: string }>((resolve) => {
        client1.once("notification:new", resolve);
      });
      const publisher = new SocketNotificationPublisher();
      publisher.publish({
        id: new Types.ObjectId().toString(),
        recipientId: u1!._id.toString(),
        type: NotificationType.SYSTEM,
        title: "Welcome Volunteer",
        message: "You joined the activity",
        isRead: false,
        createdAt: new Date(),
      });
      const receivedNotif = await notifPromise;
      expect(receivedNotif.title).toBe("Welcome Volunteer");

      // 2. Unauthorized user & SERVICE_PROVIDER mode cannot join activity room
      const joinDenied = await new Promise<{ ok: boolean; error?: string }>((resolve) => {
        clientOut.emit("activity:join", { issueId: issue._id.toString() }, resolve);
      });
      expect(joinDenied.ok).toBe(false);

      const provDenied = await new Promise<{ ok: boolean; error?: string }>((resolve) => {
        clientProv.emit("activity:join", { issueId: issue._id.toString() }, resolve);
      });
      expect(provDenied.ok).toBe(false);

      // 3. Registered participants join & exchange broadcast + idempotent message
      const join1 = await new Promise<{ ok: boolean }>((resolve) => {
        client1.emit("activity:join", { issueId: issue._id.toString() }, resolve);
      });
      const join2 = await new Promise<{ ok: boolean }>((resolve) => {
        client2.emit("activity:join", { issueId: issue._id.toString() }, resolve);
      });
      expect(join1.ok).toBe(true);
      expect(join2.ok).toBe(true);

      const msgBroadcast = new Promise<{ message: string; senderId: string }>((resolve) => {
        client2.once("message:new", resolve);
      });

      const sendAck = await new Promise<{ ok: boolean; ack?: { messageId: string } }>((resolve) => {
        client1.emit(
          "message:send",
          {
            issueId: issue._id.toString(),
            message: "Bringing gloves and bags!",
            clientMessageId: `cmsg-${ts}`,
          },
          resolve
        );
      });
      expect(sendAck.ok).toBe(true);
      const broadcasted = await msgBroadcast;
      expect(broadcasted.message).toBe("Bringing gloves and bags!");

      // Duplicate clientMessageId succeeds idempotently without creating second DB message
      const dupAck = await new Promise<{ ok: boolean; ack?: { messageId: string } }>((resolve) => {
        client1.emit(
          "message:send",
          {
            issueId: issue._id.toString(),
            message: "Bringing gloves and bags!",
            clientMessageId: `cmsg-${ts}`,
          },
          resolve
        );
      });
      expect(dupAck.ok).toBe(true);
      expect(dupAck.ack?.messageId).toBe(sendAck.ack?.messageId);

      client1.emit("activity:leave", { issueId: issue._id.toString() });
    } finally {
      client1.disconnect();
      client2.disconnect();
      clientOut.disconnect();
      clientProv.disconnect();
    }
  });
});
