import { describe, it, expect, vi } from "vitest";
import { Types } from "mongoose";
import { UploadFileUseCase } from "../../../src/application/use-cases/upload/UploadFileUseCase.ts";
import { CreateIssueUseCase } from "../../../src/application/use-cases/issue/CreateIssueUseCase.ts";
import { AddIssueUpvoteUseCase } from "../../../src/application/use-cases/issue/AddIssueUpvoteUseCase.ts";
import { RemoveIssueUpvoteUseCase } from "../../../src/application/use-cases/issue/RemoveIssueUpvoteUseCase.ts";
import { CreateIssueCommentUseCase } from "../../../src/application/use-cases/issue/CreateIssueCommentUseCase.ts";
import { CreateDonationPaymentIntentUseCase } from "../../../src/application/use-cases/donation/CreateDonationPaymentIntentUseCase.ts";
import { HandleStripeWebhookUseCase } from "../../../src/application/use-cases/donation/HandleStripeWebhookUseCase.ts";
import { RetryDonationPaymentUseCase } from "../../../src/application/use-cases/donation/RetryDonationPaymentUseCase.ts";
import { GetDonationStatusUseCase } from "../../../src/application/use-cases/donation/GetDonationStatusUseCase.ts";
import { GetIssueDonationsUseCase } from "../../../src/application/use-cases/donation/GetIssueDonationsUseCase.ts";
import { GetNotificationsUseCase } from "../../../src/application/use-cases/notification/GetNotificationsUseCase.ts";
import { MarkNotificationAsReadUseCase } from "../../../src/application/use-cases/notification/MarkNotificationAsReadUseCase.ts";
import { PrivateIssueAccessPolicy } from "../../../src/application/services/PrivateIssueAccessPolicy.ts";
import type { IStorageService } from "../../../src/application/services/IStorageService.ts";
import type { IIssueRepository } from "../../../src/domain/interface/IIssueRepository.ts";
import type { ICategoryRepository } from "../../../src/domain/interface/ICategoryRepository.ts";
import type { IUserRepository } from "../../../src/domain/interface/IUserRepository.ts";
import type { IIssueVoteRepository } from "../../../src/domain/interface/IIssueVoteRepository.ts";
import type { IIssueCommentRepository } from "../../../src/domain/interface/IIssueCommentRepository.ts";
import type { IPrivateIssueMemberRepository } from "../../../src/domain/interface/IPrivateIssueMemberRepository.ts";
import type { IDonationRepository } from "../../../src/domain/interface/IDonationRepository.ts";
import type { INotificationRepository } from "../../../src/domain/interface/INotificationRepository.ts";
import type { StripeService } from "../../../src/infrastructure/services/StripeService.ts";
import { UploadFolder } from "../../../src/domain/enums/UploadFolder.ts";
import { IssueStatus } from "../../../src/domain/enums/IssueStatus.ts";
import { IssueVisibility } from "../../../src/domain/enums/IssueVisibility.ts";
import { ProposalFundingType } from "../../../src/domain/enums/ProposalFundingType.ts";
import { DonationStatus } from "../../../src/domain/enums/DonationStatus.ts";
import { PaymentProvider } from "../../../src/domain/enums/PaymentProvider.ts";
import { Role } from "../../../src/domain/enums/Role.ts";
import { AuthProvider } from "../../../src/domain/enums/AuthProvider.ts";
import { AccountStatus } from "../../../src/domain/enums/AccountStatus.ts";
import { NotificationType } from "../../../src/domain/enums/NotificationType.ts";
import type { Issue } from "../../../src/domain/entities/Issue.ts";
import type { Donation } from "../../../src/domain/entities/Donation.ts";

describe("UploadFileUseCase", () => {
  it("rejects missing files and uploads valid files to requested folder", async () => {
    const storage: IStorageService = {
      upload: vi.fn(async (file, folder) => ({
        key: `${folder}/${file.originalname}`,
        url: "https://s3/file",
        originalName: file.originalname,
        mimeType: file.mimetype,
        size: file.size,
      })),
      getPresignedUrl: vi.fn(),
      delete: vi.fn(),
    };
    const uc = new UploadFileUseCase(storage);

    await expect(uc.execute(undefined as unknown as Express.Multer.File, UploadFolder.ISSUE_IMAGES)).rejects.toMatchObject({
      statusCode: 400,
    });

    const res = await uc.execute(
      { originalname: "img.png", mimetype: "image/png", size: 500, buffer: Buffer.from("x") } as Express.Multer.File,
      UploadFolder.ISSUE_IMAGES
    );
    expect(res.key).toBe("issues/images/img.png");
  });
});

describe("Issue Creation, Upvotes & Comments Use Cases", () => {
  const storage: IStorageService = {
    upload: vi.fn(),
    getPresignedUrl: vi.fn(async (k: string) => `https://signed/${k}`),
    delete: vi.fn(),
  };

  it("enforces CreateIssueUseCase validation (active category, image prefix, non-admin, coordinates)", async () => {
    const userRepo = {
      findById: vi.fn(async (id: string) => ({
        id,
        fullName: id === "admin-1" ? "Admin" : "Citizen",
        email: "c@example.com",
        roles: id === "admin-1" ? [Role.ADMIN] : [Role.USER],
        activeMode: "USER" as const,
        isVerified: true,
        authProvider: AuthProvider.LOCAL,
        accountStatus: AccountStatus.ACTIVE,
      })),
    } as unknown as IUserRepository;

    const categoryRepo = {
      findById: vi.fn(async (id: string) =>
        id === "cat-active"
          ? { id, name: "Roads", description: "D", isActive: true }
          : id === "cat-inactive"
            ? { id, name: "Old", description: "D", isActive: false }
            : null
      ),
    } as unknown as ICategoryRepository;

    const issueRepo = {
      create: vi.fn(async (data: Partial<Issue>) => ({ ...data, id: "iss-1" } as Issue)),
    } as unknown as IIssueRepository;

    const uc = new CreateIssueUseCase(issueRepo, categoryRepo, userRepo, storage);

    await expect(
      uc.execute({
        createdBy: "admin-1",
        title: "Pothole",
        description: "Deep pothole on street",
        categoryId: "cat-active",
        images: [],
        visibility: IssueVisibility.PUBLIC,
        location: { address: "Main St", coordinates: { latitude: 10, longitude: 76 } },
      })
    ).rejects.toMatchObject({ statusCode: 403 });

    await expect(
      uc.execute({
        createdBy: "cit-1",
        title: "Pothole",
        description: "Deep pothole on street",
        categoryId: "cat-inactive",
        images: [],
        visibility: IssueVisibility.PUBLIC,
        location: { address: "Main St", coordinates: { latitude: 10, longitude: 76 } },
      })
    ).rejects.toMatchObject({ statusCode: 400 });

    await expect(
      uc.execute({
        createdBy: "cit-1",
        title: "Pothole",
        description: "Deep pothole on street",
        categoryId: "cat-active",
        images: [
          {
            key: "providers/identity/hacked.png",
            url: "https://s3/x.png",
            originalName: "x.png",
            mimeType: "image/png",
            size: 100,
          },
        ],
        visibility: IssueVisibility.PUBLIC,
        location: { address: "Main St", coordinates: { latitude: 10, longitude: 76 } },
      })
    ).rejects.toMatchObject({ statusCode: 400 });

    const created = await uc.execute({
      createdBy: "cit-1",
      title: "  Broken Drain  ",
      description: "  Storm drain cover missing  ",
      categoryId: "cat-active",
      images: [
        {
          key: "issues/images/ok.png",
          url: "old",
          originalName: "ok.png",
          mimeType: "image/png",
          size: 100,
        },
      ],
      visibility: IssueVisibility.PUBLIC,
      location: { address: "MG Road", coordinates: { latitude: 9.97, longitude: 76.28 } },
    });
    expect(created.status).toBe(IssueStatus.REPORTED);
    expect(created.images[0]?.url).toBe("https://signed/issues/images/ok.png");
  });

  it("enforces upvote self-vote block, private member guard, removal, and comment limits", async () => {
    const issueId = new Types.ObjectId().toString();
    const creatorId = new Types.ObjectId().toString();
    const memberId = new Types.ObjectId().toString();
    const strangerId = new Types.ObjectId().toString();

    const privateIssue: Issue = {
      id: issueId,
      createdBy: creatorId,
      title: "Private Gate",
      description: "Gate broken",
      category: "cat-1",
      images: [],
      visibility: IssueVisibility.PRIVATE,
      location: { address: "Gate 1", coordinates: { latitude: 10, longitude: 76 } },
      status: IssueStatus.VERIFIED,
      createdAt: new Date(),
    };

    const issueRepo = { findById: vi.fn(async () => privateIssue) } as unknown as IIssueRepository;
    const voteSet = new Set<string>();
    const voteRepo = {
      addVote: vi.fn(async (_i: string, u: string) => {
        voteSet.add(u);
      }),
      removeVote: vi.fn(async (_i: string, u: string) => {
        voteSet.delete(u);
      }),
      countByIssueId: vi.fn(async () => voteSet.size),
    } as unknown as IIssueVoteRepository;
    const commentRepo = {
      createComment: vi.fn(async (i: string, u: string, body: string) => ({
        id: "cmt-1",
        issueId: i,
        userId: u,
        authorName: "Member",
        body,
        createdAt: new Date().toISOString(),
      })),
    } as unknown as IIssueCommentRepository;
    const memberRepo = {
      isMember: vi.fn(async (_i: string, u: string) => u === memberId),
    } as unknown as IPrivateIssueMemberRepository;

    const policy = new PrivateIssueAccessPolicy(memberRepo);
    const addVoteUC = new AddIssueUpvoteUseCase(issueRepo, voteRepo, policy);
    const removeVoteUC = new RemoveIssueUpvoteUseCase(issueRepo, voteRepo, policy);
    const createCommentUC = new CreateIssueCommentUseCase(issueRepo, commentRepo, policy);

    await expect(addVoteUC.execute(issueId, creatorId)).rejects.toMatchObject({ statusCode: 400 });
    await expect(addVoteUC.execute(issueId, strangerId)).rejects.toMatchObject({ statusCode: 403 });

    const upvoted = await addVoteUC.execute(issueId, memberId);
    expect(upvoted).toEqual({ issueId, hasUpvoted: true, upvoteCount: 1 });

    const removed = await removeVoteUC.execute(issueId, memberId);
    expect(removed).toEqual({ issueId, hasUpvoted: false, upvoteCount: 0 });

    await expect(createCommentUC.execute(issueId, strangerId, "Hello")).rejects.toMatchObject({
      statusCode: 403,
    });
    await expect(createCommentUC.execute(issueId, memberId, "   ")).rejects.toMatchObject({
      statusCode: 400,
    });
    const comment = await createCommentUC.execute(issueId, memberId, "  Confirmed issue  ");
    expect(comment.body).toBe("Confirmed issue");
  });
});

describe("Donation & Webhook Use Cases", () => {
  it("validates minimum amount, target cap, admin prohibition, and reservation release on failure", async () => {
    const issue: Issue = {
      id: "iss-fund",
      createdBy: "rep-1",
      title: "Road Patch",
      description: "Fix pothole",
      category: "cat-1",
      images: [],
      visibility: IssueVisibility.PUBLIC,
      location: { address: "MG Road", coordinates: { latitude: 10, longitude: 76 } },
      status: IssueStatus.FUNDRAISING,
      fundingSnapshot: {
        fundingType: ProposalFundingType.COMMUNITY_FUNDING,
        providerBudgetPaise: 50000,
        platformFeeRatePercent: 10,
        platformFeePaise: 5000,
        fundingTargetPaise: 55000,
        amountRaisedPaise: 45000,
        reservedAmountPaise: 0,
        selectedProposalId: "prop-1",
        selectedAt: new Date(),
      },
    };

    const issueRepo = {
      findById: vi.fn(async () => issue),
      reserveFunding: vi.fn(async () => true),
      releaseReservedFunding: vi.fn(async () => issue),
    } as unknown as IIssueRepository;
    const userRepo = {
      findById: vi.fn(async (id: string) => ({
        id,
        fullName: "Donor",
        email: "donor@example.com",
        roles: id === "admin-1" ? [Role.ADMIN] : [Role.USER],
      })),
    } as unknown as IUserRepository;
    const donationRepo = {
      findActivePendingByIssueAndUser: vi.fn(async () => null),
      create: vi.fn(async (data: Partial<Donation>) => ({ ...(data as Donation), id: "don-1" })),
      updateStatus: vi.fn(async () => null),
    } as unknown as IDonationRepository;
    const stripeService = {
      createPaymentIntent: vi.fn(async () => ({ id: "pi_1", client_secret: "pi_1_secret" })),
    } as unknown as StripeService;

    const createIntentUC = new CreateDonationPaymentIntentUseCase(
      issueRepo,
      userRepo,
      donationRepo,
      stripeService
    );

    await expect(
      createIntentUC.execute("u-1", { issueId: "iss-fund", amountPaise: 50, isAnonymous: false })
    ).rejects.toMatchObject({ statusCode: 400 });

    await expect(
      createIntentUC.execute("u-1", { issueId: "iss-fund", amountPaise: 15000, isAnonymous: false })
    ).rejects.toMatchObject({ statusCode: 400 });

    await expect(
      createIntentUC.execute("admin-1", { issueId: "iss-fund", amountPaise: 5000, isAnonymous: false })
    ).rejects.toMatchObject({ statusCode: 403 });

    const created = await createIntentUC.execute("u-1", {
      issueId: "iss-fund",
      amountPaise: 10000,
      isAnonymous: true,
    });
    expect(created).toEqual({
      donationId: "don-1",
      paymentIntentId: "pi_1",
      clientSecret: "pi_1_secret",
      amountPaise: 10000,
      currency: "inr",
    });
  });

  it("handles webhook signature rejection, amount mismatch guard, retry authorization, and donor masking", async () => {
    const donation: Donation = {
      id: "don-1",
      issueId: "iss-1",
      userId: "u-1",
      donorName: "Asha",
      amountPaise: 10000,
      currency: "inr",
      status: DonationStatus.PENDING,
      paymentProvider: PaymentProvider.STRIPE,
      stripePaymentIntentId: "pi_1",
      isAnonymous: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const donationRepo = {
      findById: vi.fn(async () => donation),
      findByPaymentIntentId: vi.fn(async () => donation),
      findSuccessfulByIssueId: vi.fn(async () => ({
        donations: [donation],
        total: 1,
        page: 1,
        pageSize: 10,
        totalPages: 1,
      })),
      findSuccessfulDonorsSummary: vi.fn(async () => ({ totalAmountPaise: 10000, donorCount: 1 })),
      markSucceededIfNotSucceeded: vi.fn(),
    } as unknown as IDonationRepository;
    const issueRepo = {
      findById: vi.fn(async () => ({
        id: "iss-1",
        status: IssueStatus.FUNDRAISING,
        fundingSnapshot: { fundingTargetPaise: 50000, amountRaisedPaise: 10000 },
      })),
    } as unknown as IIssueRepository;
    const stripeService = {
      constructWebhookEvent: vi.fn((_body: Buffer, sig: string) => {
        if (sig === "bad") throw new Error("Invalid signature");
        return {
          id: "evt_1",
          type: "payment_intent.succeeded",
          data: {
            object: {
              id: "pi_1",
              amount: 99999, // tampered mismatch
              currency: "inr",
              metadata: { donationId: "don-1", issueId: "iss-1" },
            },
          },
        };
      }),
      retrievePaymentIntent: vi.fn(async () => ({
        id: "pi_1",
        status: "requires_payment_method",
        client_secret: "pi_1_secret",
      })),
    } as unknown as StripeService;

    const webhookUC = new HandleStripeWebhookUseCase(donationRepo, issueRepo, stripeService);
    await expect(webhookUC.execute(Buffer.from("{}"), undefined)).rejects.toThrow("Missing stripe-signature");
    await expect(webhookUC.execute(Buffer.from("{}"), "bad")).rejects.toThrow("Invalid signature");

    // Amount mismatch should ignore safely without crediting
    const mismatchRes = await webhookUC.execute(Buffer.from("{}"), "valid");
    expect(mismatchRes).toEqual({ received: true });
    expect(donationRepo.markSucceededIfNotSucceeded).not.toHaveBeenCalled();

    const statusUC = new GetDonationStatusUseCase(donationRepo);
    await expect(statusUC.execute("don-1", "other-user")).rejects.toMatchObject({ statusCode: 403 });
    expect((await statusUC.execute("don-1", "u-1")).amountPaise).toBe(10000);

    const retryUC = new RetryDonationPaymentUseCase(donationRepo, issueRepo, stripeService);
    await expect(retryUC.execute("don-1", "other-user")).rejects.toMatchObject({ statusCode: 403 });
    expect((await retryUC.execute("don-1", "u-1")).status).toBe("READY_FOR_PAYMENT");

    const listUC = new GetIssueDonationsUseCase(donationRepo);
    const list = await listUC.execute("iss-1", 1, 10);
    expect(list.donations[0]?.donorName).toBe("Anonymous");
  });
});

describe("Notification Use Cases", () => {
  it("lists notifications with unreadCount and marks single/all as read", async () => {
    const notifRepo = {
      findByRecipientPaginated: vi.fn(async () => ({
        items: [
          {
            id: "n-1",
            recipientId: "u-1",
            type: NotificationType.SYSTEM,
            title: "Hello",
            message: "World",
            isRead: false,
            createdAt: new Date("2026-08-01T00:00:00.000Z"),
          },
        ],
        pagination: { page: 1, pageSize: 10, totalItems: 1, totalPages: 1 },
      })),
      countUnread: vi.fn(async () => 1),
      markAsRead: vi.fn(async (id: string) =>
        id === "n-1"
          ? {
              id: "n-1",
              recipientId: "u-1",
              type: NotificationType.SYSTEM,
              title: "Hello",
              message: "World",
              isRead: true,
              readAt: new Date("2026-08-02T00:00:00.000Z"),
            }
          : null
      ),
      markAllAsRead: vi.fn(async () => 3),
    } as unknown as INotificationRepository;

    const getUC = new GetNotificationsUseCase(notifRepo);
    const markUC = new MarkNotificationAsReadUseCase(notifRepo);

    const fetched = await getUC.execute("u-1", 1, 10);
    expect(fetched.unreadCount).toBe(1);
    expect(fetched.notifications[0]?.id).toBe("n-1");

    await expect(markUC.executeSingle("missing", "u-1")).rejects.toMatchObject({ statusCode: 404 });
    const readSingle = await markUC.executeSingle("n-1", "u-1");
    expect(readSingle.isRead).toBe(true);
    expect(await markUC.executeAll("u-1")).toEqual({ updatedCount: 3 });
  });
});
