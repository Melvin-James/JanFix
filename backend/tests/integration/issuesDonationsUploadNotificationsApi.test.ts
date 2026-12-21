import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from "vitest";
import request from "supertest";
import { Types } from "mongoose";
import type Stripe from "stripe";
import {
  connectTestDatabase,
  disconnectTestDatabase,
  deleteTestOwnedDocuments,
} from "../setup/mongoTestHarness.ts";
import { cleanupTestJanFixFundsLedger } from "../../src/tests/helpers/janFixFundsTestHelper.ts";
import app from "../../src/app.ts";
import { UserModel } from "../../src/infrastructure/models/UserModel.ts";
import { CategoryModel } from "../../src/infrastructure/models/CategoryModel.ts";
import { IssueModel } from "../../src/infrastructure/models/IssueModel.ts";
import { ProposalModel } from "../../src/infrastructure/models/ProposalModel.ts";
import { DonationModel } from "../../src/infrastructure/models/DonationModel.ts";
import { IssueVoteModel } from "../../src/infrastructure/models/IssueVoteModel.ts";
import { IssueCommentModel } from "../../src/infrastructure/models/IssueCommentModel.ts";
import { PrivateIssueMemberModel } from "../../src/infrastructure/models/PrivateIssueMemberModel.ts";
import { NotificationModel } from "../../src/infrastructure/models/NotificationModel.ts";
import { NotificationOutboxModel } from "../../src/infrastructure/models/NotificationOutboxModel.ts";
import { ProviderWalletModel } from "../../src/infrastructure/models/ProviderWalletModel.ts";
import { S3StorageService } from "../../src/infrastructure/storage/S3StorageService.ts";
import { StripeService } from "../../src/infrastructure/services/StripeService.ts";
import { Role } from "../../src/domain/enums/Role.ts";
import { AuthProvider } from "../../src/domain/enums/AuthProvider.ts";
import { AccountStatus } from "../../src/domain/enums/AccountStatus.ts";
import { ApplicationStatus } from "../../src/domain/enums/ApplicationStatus.ts";
import { ProviderStatus } from "../../src/domain/enums/ProviderStatus.ts";
import { ProviderType } from "../../src/domain/enums/ProviderType.ts";
import { IssueStatus } from "../../src/domain/enums/IssueStatus.ts";
import { IssueVisibility } from "../../src/domain/enums/IssueVisibility.ts";
import { ProposalFundingType } from "../../src/domain/enums/ProposalFundingType.ts";
import { ProposalStatus } from "../../src/domain/enums/ProposalStatus.ts";
import { UploadFolder } from "../../src/domain/enums/UploadFolder.ts";
import { hashData } from "../../src/shared/utils/hashUtil.ts";

describe("Issues, Private Membership, Proposals, Donations Webhook, Upload & Notifications HTTP API", () => {
  const userIds: string[] = [];
  const categoryIds: string[] = [];
  const issueIds: string[] = [];
  const proposalIds: string[] = [];
  const donationIds: string[] = [];
  const notificationIds: string[] = [];

  beforeAll(async () => {
    await connectTestDatabase();
    await Promise.all([
      UserModel.init(),
      CategoryModel.init(),
      IssueModel.init(),
      ProposalModel.init(),
      DonationModel.init(),
      IssueVoteModel.init(),
      IssueCommentModel.init(),
      PrivateIssueMemberModel.init(),
      NotificationModel.init(),
      NotificationOutboxModel.init(),
    ]);

    vi.spyOn(S3StorageService.prototype, "upload").mockImplementation(async (file, folder) => ({
      key: `${folder}/test-${file.originalname}`,
      url: `https://signed.test/${folder}/test-${file.originalname}`,
      originalName: file.originalname,
      mimeType: file.mimetype,
      size: file.size,
    }));
    vi.spyOn(S3StorageService.prototype, "getPresignedUrl").mockImplementation(
      async (key: string) => `https://signed.test/${key}`
    );
  });

  afterEach(async () => {
    if (issueIds.length > 0 || donationIds.length > 0) {
      await cleanupTestJanFixFundsLedger({
        issueIds: issueIds.map((id) => new Types.ObjectId(id)),
        donationIds: donationIds.map((id) => new Types.ObjectId(id)),
      });
    }
    if (issueIds.length > 0) {
      const objIds = issueIds.map((id) => new Types.ObjectId(id));
      await IssueVoteModel.deleteMany({ issueId: { $in: objIds } });
      await IssueCommentModel.deleteMany({ issueId: { $in: objIds } });
      await PrivateIssueMemberModel.deleteMany({ issueId: { $in: objIds } });
      await NotificationModel.deleteMany({ issueId: { $in: objIds } });
      await NotificationOutboxModel.deleteMany({ issueId: { $in: objIds } });
    }
    if (userIds.length > 0) {
      await ProviderWalletModel.deleteMany({
        providerUserId: { $in: userIds.map((id) => new Types.ObjectId(id)) },
      });
    }
    await deleteTestOwnedDocuments([
      { model: NotificationModel, ids: notificationIds },
      { model: DonationModel, ids: donationIds },
      { model: ProposalModel, ids: proposalIds },
      { model: IssueModel, ids: issueIds },
      { model: CategoryModel, ids: categoryIds },
      { model: UserModel, ids: userIds },
    ]);
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await disconnectTestDatabase();
  });

  async function loginAs(params: {
    email: string;
    fullName: string;
    roles: Role[];
    activeMode?: "USER" | "SERVICE_PROVIDER";
    categoryId?: string;
  }) {
    const passwordHash = await hashData("Password@1", 4);
    const isProvider = params.roles.includes(Role.SERVICE_PROVIDER);
    const userDoc = await UserModel.create({
      fullName: params.fullName,
      email: params.email,
      password: passwordHash,
      roles: params.roles,
      activeMode: params.activeMode ?? "USER",
      isVerified: true,
      authProvider: AuthProvider.LOCAL,
      accountStatus: AccountStatus.ACTIVE,
      ...(isProvider
        ? {
            providerProfile: {
              identity: {
                providerType: ProviderType.INDIVIDUAL,
                providerName: params.fullName,
                responsiblePersonName: params.fullName,
                address: "100 Civic Road",
                phone: "9876543210",
              },
              documents: {
                identityProof: {
                  key: "providers/identity/id.pdf",
                  url: "https://signed.test/id.pdf",
                  originalName: "id.pdf",
                  mimeType: "application/pdf",
                  size: 1000,
                },
              },
              workPreferences: {
                categoriesWillingToWork: params.categoryId ? [new Types.ObjectId(params.categoryId)] : [],
              },
              payoutDetails: {
                accountHolderName: params.fullName,
                upiId: "provider@upi",
              },
              status: {
                applicationStatus: ApplicationStatus.APPROVED,
                providerStatus: ProviderStatus.ACTIVE,
                submittedAt: new Date(),
              },
            },
          }
        : {}),
    });
    userIds.push(userDoc._id.toString());

    const agent = request.agent(app);
    await agent
      .post("/api/v1/auth/login")
      .send({ email: params.email, password: "Password@1" })
      .expect(200);
    return { userId: userDoc._id.toString(), agent };
  }

  it("handles file upload, issue creation/feed/upvotes/comments/private members, and notifications", async () => {
    const ts = Date.now();
    const cat = await CategoryModel.create({
      name: `Lighting_${ts}`,
      description: "Street lighting",
      isActive: true,
    });
    categoryIds.push(cat._id.toString());

    const { userId: reporterId, agent: reporterAgent } = await loginAs({
      email: `rep.${ts}@janfix.test`,
      fullName: "Reporter Citizen",
      roles: [Role.USER],
    });
    const { userId: memberId, agent: memberAgent } = await loginAs({
      email: `mem.${ts}@janfix.test`,
      fullName: "Member Citizen",
      roles: [Role.USER],
    });
    const { agent: outsiderAgent } = await loginAs({
      email: `out.${ts}@janfix.test`,
      fullName: "Outsider Citizen",
      roles: [Role.USER],
    });

    // 1. Upload API
    await request(app).post("/api/v1/upload").expect(401);
    await reporterAgent
      .post("/api/v1/upload")
      .field("folder", "invalid-folder")
      .attach("file", Buffer.from("png-bytes"), { filename: "photo.png", contentType: "image/png" })
      .expect(400);

    const uploadRes = await reporterAgent
      .post("/api/v1/upload")
      .field("folder", UploadFolder.ISSUE_IMAGES)
      .attach("file", Buffer.from("png-bytes"), { filename: "photo.png", contentType: "image/png" })
      .expect(200);
    const uploadedFile = uploadRes.body.data.file;
    expect(uploadedFile.key).toMatch(/^issues\/images\//);

    // 2. Create PUBLIC & PRIVATE issues
    const pubIssueRes = await reporterAgent
      .post("/api/v1/issues")
      .send({
        title: `Public Lamp Out ${ts}`,
        description: "Streetlamp near junction is dead for days.",
        categoryId: cat._id.toString(),
        images: [uploadedFile],
        visibility: IssueVisibility.PUBLIC,
        location: { address: "MG Road", coordinates: { latitude: 9.97, longitude: 76.28 } },
      })
      .expect(201);
    const pubIssueId = pubIssueRes.body.data.id as string;
    issueIds.push(pubIssueId);

    // Upvote + comment + my-reports + public-map + public-stats
    await reporterAgent.post(`/api/v1/issues/${pubIssueId}/upvote`).expect(400); // creator blocked
    const upvoted = await memberAgent.post(`/api/v1/issues/${pubIssueId}/upvote`).expect(200);
    expect(upvoted.body.data.upvoteCount).toBe(1);
    await memberAgent.delete(`/api/v1/issues/${pubIssueId}/upvote`).expect(200);

    await memberAgent
      .post(`/api/v1/issues/${pubIssueId}/comments`)
      .send({ body: "Confirmed on evening walk." })
      .expect(201);
    const commentsRes = await memberAgent.get(`/api/v1/issues/${pubIssueId}/comments`).expect(200);
    expect(commentsRes.body.data).toHaveLength(1);

    const myReports = await reporterAgent.get("/api/v1/issues/my-reports").expect(200);
    expect(myReports.body.data.some((i: { id: string }) => i.id === pubIssueId)).toBe(true);

    const mapRes = await memberAgent.get("/api/v1/issues/public-map").expect(200);
    expect(mapRes.body.data.issues.some((i: { id: string }) => i.id === pubIssueId)).toBe(true);
    await memberAgent.get("/api/v1/issues/public-stats").expect(200);

    // 3. Private issue membership access enforcement
    const privDoc = await IssueModel.create({
      createdBy: new Types.ObjectId(reporterId),
      title: `Private Gate ${ts}`,
      description: "Private society gate broken",
      category: cat._id,
      images: [],
      visibility: IssueVisibility.PRIVATE,
      location: { address: "Gate 1", coordinates: { latitude: 9.98, longitude: 76.29 } },
      status: IssueStatus.VERIFIED,
    });
    const privIssueId = privDoc._id.toString();
    issueIds.push(privIssueId);

    await reporterAgent
      .post(`/api/v1/private-issues/${privIssueId}/members`)
      .send({ userIds: [memberId] })
      .expect(200);

    await memberAgent.get(`/api/v1/issues/${privIssueId}`).expect(200);
    await outsiderAgent.get(`/api/v1/issues/${privIssueId}`).expect(403);

    // 4. Notifications HTTP API (adding private issue member already created a real notification)
    const notifList = await memberAgent.get("/api/v1/notifications").expect(200);
    expect(notifList.body.data.unreadCount).toBe(1);
    const notifId = notifList.body.data.notifications[0]?.id as string;
    expect(notifId).toBeTruthy();
    await memberAgent.patch(`/api/v1/notifications/${notifId}/read`).expect(200);
    await memberAgent.patch("/api/v1/notifications/read-all").expect(200);
  });

  it("handles Stripe donation intent, raw-body webhook signature, atomic GOAL_REACHED transition, and retry", async () => {
    const ts = Date.now();
    const cat = await CategoryModel.create({
      name: `FundCat_${ts}`,
      description: "Community projects",
      isActive: true,
    });
    categoryIds.push(cat._id.toString());

    const { userId: donorId, agent: donorAgent } = await loginAs({
      email: `donor.${ts}@janfix.test`,
      fullName: "Generous Donor",
      roles: [Role.USER],
    });
    const { userId: provId, agent: provAgent } = await loginAs({
      email: `prov.prop.${ts}@janfix.test`,
      fullName: "FixIt Provider",
      roles: [Role.USER, Role.SERVICE_PROVIDER],
      activeMode: "SERVICE_PROVIDER",
      categoryId: cat._id.toString(),
    });

    // Verified issue for provider proposal API
    const verifiedIssue = await IssueModel.create({
      createdBy: new Types.ObjectId(donorId),
      title: `Proposal Target ${ts}`,
      description: "Needs resurfacing",
      category: cat._id,
      images: [],
      visibility: IssueVisibility.PUBLIC,
      location: { address: "Park Ave", coordinates: { latitude: 9.96, longitude: 76.27 } },
      status: IssueStatus.VERIFIED,
      proposalDeadlineAt: new Date(Date.now() + 86_400_000),
    });
    issueIds.push(verifiedIssue._id.toString());

    const propRes = await provAgent
      .post(`/api/v1/provider/issues/${verifiedIssue._id.toString()}/proposals`)
      .send({
        estimatedTeamSize: 4,
        estimatedDurationHours: 6,
        budgetItems: [{ heading: "Bitumen", amountRupees: 1000 }],
        executionRoadmap: [
          { heading: "Resurface", description: "Lay asphalt", startTime: "09:00", endTime: "15:00" },
        ],
      })
      .expect(201);
    proposalIds.push(propRes.body.data.id);

    await provAgent
      .get(`/api/v1/provider/issues/${verifiedIssue._id.toString()}/proposals/me`)
      .expect(200);
    await provAgent.get("/api/v1/provider/wallet").expect(200);
    await provAgent.get("/api/v1/provider/revenue/overview").expect(200);

    // Fundraising issue for Stripe donation + raw webhook
    const fundraisingIssueId = new Types.ObjectId();
    const selectedProp = await ProposalModel.create({
      issueId: fundraisingIssueId,
      providerId: new Types.ObjectId(provId),
      providerType: ProviderType.INDIVIDUAL,
      fundingType: ProposalFundingType.COMMUNITY_FUNDING,
      issueSnapshot: {
        title: `Fundraising Road ${ts}`,
        description: "Community funded road fix",
      },
      estimatedTeamSize: 2,
      estimatedDurationHours: 4,
      budgetItems: [{ heading: "Tools", amountPaise: 10000 }],
      totalBudgetPaise: 10000,
      executionRoadmap: [
        { heading: "Fix", description: "Repair", startTime: "09:00", endTime: "13:00", order: 0 },
      ],
      status: ProposalStatus.SELECTED,
    });
    proposalIds.push(selectedProp._id.toString());

    const fundraisingIssue = await IssueModel.create({
      _id: fundraisingIssueId,
      createdBy: new Types.ObjectId(donorId),
      title: `Fundraising Road ${ts}`,
      description: "Community funded road fix",
      category: cat._id,
      images: [],
      visibility: IssueVisibility.PUBLIC,
      location: { address: "2nd Cross", coordinates: { latitude: 9.95, longitude: 76.26 } },
      status: IssueStatus.FUNDRAISING,
      selectedProposalId: selectedProp._id,
      fundingSnapshot: {
        fundingType: ProposalFundingType.COMMUNITY_FUNDING,
        providerBudgetPaise: 10000,
        platformFeeRatePercent: 10,
        platformFeePaise: 1000,
        fundingTargetPaise: 11000,
        amountRaisedPaise: 0,
        reservedAmountPaise: 0,
        selectedProposalId: selectedProp._id,
        selectedAt: new Date(),
      },
    });
    const fundIssueId = fundraisingIssue._id.toString();
    issueIds.push(fundIssueId);

    const piId = `pi_int_${ts}`;
    vi.spyOn(StripeService.prototype, "createPaymentIntent").mockResolvedValue({
      id: piId,
      client_secret: `${piId}_secret`,
      amount: 11000,
      currency: "inr",
      status: "requires_payment_method",
    } as unknown as Stripe.PaymentIntent);
    vi.spyOn(StripeService.prototype, "retrievePaymentIntent").mockResolvedValue({
      id: piId,
      client_secret: `${piId}_secret`,
      amount: 11000,
      currency: "inr",
      status: "requires_payment_method",
    } as unknown as Stripe.PaymentIntent);

    const intentRes = await donorAgent
      .post("/api/v1/donations/create-intent")
      .send({ issueId: fundIssueId, amountPaise: 11000, isAnonymous: true })
      .expect(201);
    const donationId = intentRes.body.data.donationId as string;
    donationIds.push(donationId);

    const retryRes = await donorAgent.post(`/api/v1/donations/${donationId}/retry`).expect(200);
    expect(retryRes.body.data.status).toBe("READY_FOR_PAYMENT");

    vi.spyOn(StripeService.prototype, "constructWebhookEvent").mockImplementation((payload, sig) => {
      expect(Buffer.isBuffer(payload)).toBe(true);
      if (sig === "invalid-sig") throw new Error("Signature verification failed");
      return {
        id: `evt_${ts}`,
        type: "payment_intent.succeeded",
        data: {
          object: {
            id: piId,
            amount: 11000,
            currency: "inr",
            created: Math.floor(Date.now() / 1000),
            metadata: { donationId, issueId: fundIssueId },
          },
        },
      } as unknown as Stripe.Event;
    });

    await request(app)
      .post("/api/v1/donations/webhook")
      .set("stripe-signature", "invalid-sig")
      .set("Content-Type", "application/json")
      .send(JSON.stringify({ id: "evt_bad" }))
      .expect(400);

    await request(app)
      .post("/api/v1/donations/webhook")
      .set("stripe-signature", "valid-sig")
      .set("Content-Type", "application/json")
      .send(JSON.stringify({ id: `evt_${ts}` }))
      .expect(200);

    const statusRes = await donorAgent.get(`/api/v1/donations/${donationId}/status`).expect(200);
    expect(statusRes.body.data.status).toBe("SUCCEEDED");

    const updatedIssue = await IssueModel.findById(fundIssueId).lean();
    expect(updatedIssue?.status).toBe(IssueStatus.GOAL_REACHED);

    const publicDonations = await request(app).get(`/api/v1/donations/issues/${fundIssueId}`).expect(200);
    expect(publicDonations.body.data.donations[0]?.donorName).toBe("Anonymous");
  });
});
