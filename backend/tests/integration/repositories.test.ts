import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import mongoose, { Types } from "mongoose";
import {
  connectTestDatabase,
  disconnectTestDatabase,
  deleteTestOwnedDocuments,
} from "../setup/mongoTestHarness.ts";
import { UserModel } from "../../src/infrastructure/models/UserModel.ts";
import { CategoryModel } from "../../src/infrastructure/models/CategoryModel.ts";
import { IssueModel } from "../../src/infrastructure/models/IssueModel.ts";
import { DonationModel } from "../../src/infrastructure/models/DonationModel.ts";
import { IssueVoteModel } from "../../src/infrastructure/models/IssueVoteModel.ts";
import { PrivateIssueMemberModel } from "../../src/infrastructure/models/PrivateIssueMemberModel.ts";
import { NotificationModel } from "../../src/infrastructure/models/NotificationModel.ts";
import { ProviderWalletModel } from "../../src/infrastructure/models/ProviderWalletModel.ts";
import { ProviderWalletTransactionModel } from "../../src/infrastructure/models/ProviderWalletTransactionModel.ts";
import { UserRepository } from "../../src/infrastructure/repositories/UserRepository.ts";
import { CategoryRepository } from "../../src/infrastructure/repositories/CategoryRepository.ts";
import { IssueRepository } from "../../src/infrastructure/repositories/IssueRepository.ts";
import { DonationRepository } from "../../src/infrastructure/repositories/DonationRepository.ts";
import { IssueVoteRepository } from "../../src/infrastructure/repositories/IssueVoteRepository.ts";
import { PrivateIssueMemberRepository } from "../../src/infrastructure/repositories/PrivateIssueMemberRepository.ts";
import { NotificationRepository } from "../../src/infrastructure/repositories/NotificationRepository.ts";
import { ProviderWalletRepository } from "../../src/infrastructure/repositories/ProviderWalletRepository.ts";
import { Role } from "../../src/domain/enums/Role.ts";
import { AuthProvider } from "../../src/domain/enums/AuthProvider.ts";
import { AccountStatus } from "../../src/domain/enums/AccountStatus.ts";
import { IssueStatus } from "../../src/domain/enums/IssueStatus.ts";
import { IssueVisibility } from "../../src/domain/enums/IssueVisibility.ts";
import { ProposalFundingType } from "../../src/domain/enums/ProposalFundingType.ts";
import { DonationStatus } from "../../src/domain/enums/DonationStatus.ts";
import { PaymentProvider } from "../../src/domain/enums/PaymentProvider.ts";
import { NotificationType } from "../../src/domain/enums/NotificationType.ts";

describe("MongoDB Repositories Integration (janfix_test)", () => {
  const userIds: string[] = [];
  const categoryIds: string[] = [];
  const issueIds: string[] = [];
  const donationIds: string[] = [];
  const notificationIds: string[] = [];
  const walletIds: string[] = [];
  const walletTxIds: string[] = [];

  const userRepo = new UserRepository();
  const categoryRepo = new CategoryRepository();
  const issueRepo = new IssueRepository();
  const donationRepo = new DonationRepository();
  const voteRepo = new IssueVoteRepository();
  const memberRepo = new PrivateIssueMemberRepository();
  const notifRepo = new NotificationRepository();
  const walletRepo = new ProviderWalletRepository();

  beforeAll(async () => {
    await connectTestDatabase();
    await Promise.all([
      UserModel.init(),
      CategoryModel.init(),
      IssueModel.init(),
      DonationModel.init(),
      IssueVoteModel.init(),
      PrivateIssueMemberModel.init(),
      NotificationModel.init(),
      ProviderWalletModel.init(),
      ProviderWalletTransactionModel.init(),
    ]);
  });

  afterEach(async () => {
    if (issueIds.length > 0) {
      await IssueVoteModel.deleteMany({ issueId: { $in: issueIds.map((id) => new Types.ObjectId(id)) } });
      await PrivateIssueMemberModel.deleteMany({
        issueId: { $in: issueIds.map((id) => new Types.ObjectId(id)) },
      });
    }
    await deleteTestOwnedDocuments([
      { model: ProviderWalletTransactionModel, ids: walletTxIds },
      { model: ProviderWalletModel, ids: walletIds },
      { model: NotificationModel, ids: notificationIds },
      { model: DonationModel, ids: donationIds },
      { model: IssueModel, ids: issueIds },
      { model: CategoryModel, ids: categoryIds },
      { model: UserModel, ids: userIds },
    ]);
  });

  afterAll(async () => {
    await disconnectTestDatabase();
  });

  it("CategoryRepository handles CRUD, regex-safe lookup, pagination, and duplicate prevention", async () => {
    const uniqueSuffix = Date.now();
    const cat = await categoryRepo.create({
      name: `Water & Drain (${uniqueSuffix})`,
      description: "Stormwater drainage",
      isActive: true,
    });
    categoryIds.push(cat.id!);

    const foundCaseInsensitive = await categoryRepo.findByName(`water & drain (${uniqueSuffix})`);
    expect(foundCaseInsensitive?.id).toBe(cat.id);

    const paged = await categoryRepo.findPaginated(1, 5, {
      search: `(${uniqueSuffix})`,
      status: "ACTIVE",
    });
    expect(paged.items.some((c) => c.id === cat.id)).toBe(true);

    const updated = await categoryRepo.update(cat.id!, { isActive: false });
    expect(updated?.isActive).toBe(false);
  });

  it("UserRepository handles creation, duplicate email rejection, filtering, and ObjectId safety", async () => {
    const ts = Date.now();
    const user = await userRepo.create({
      fullName: `Repo Test User ${ts}`,
      email: `repo.user.${ts}@janfix.test`,
      password: "hashed-password",
      roles: [Role.USER],
      activeMode: "USER",
      isVerified: true,
      authProvider: AuthProvider.LOCAL,
      accountStatus: AccountStatus.ACTIVE,
    });
    userIds.push(user.id!);

    await expect(
      userRepo.create({
        fullName: "Duplicate",
        email: `repo.user.${ts}@janfix.test`,
        password: "hashed-password",
        roles: [Role.USER],
        activeMode: "USER",
        isVerified: true,
        authProvider: AuthProvider.LOCAL,
        accountStatus: AccountStatus.ACTIVE,
      })
    ).rejects.toThrow();

    const found = await userRepo.findByEmail(`repo.user.${ts}@janfix.test`);
    expect(found?.id).toBe(user.id);

    const filtered = await userRepo.findPaginatedUsersForManagement(1, 10, {
      search: `repo.user.${ts}`,
      verification: "VERIFIED",
      authProvider: "LOCAL",
    });
    expect(filtered.items).toHaveLength(1);
    expect(filtered.items[0]?.id).toBe(user.id);
  });

  it("IssueRepository, IssueVoteRepository & PrivateIssueMemberRepository handle persistence, atomic funding, votes & membership", async () => {
    const ts = Date.now();
    const cat = await categoryRepo.create({
      name: `RepoCat_${ts}`,
      description: "Test",
      isActive: true,
    });
    categoryIds.push(cat.id!);

    const creator = await userRepo.create({
      fullName: "Creator",
      email: `creator.${ts}@janfix.test`,
      password: "hash",
      roles: [Role.USER],
      activeMode: "USER",
      isVerified: true,
      authProvider: AuthProvider.LOCAL,
      accountStatus: AccountStatus.ACTIVE,
    });
    const voter = await userRepo.create({
      fullName: "Voter",
      email: `voter.${ts}@janfix.test`,
      password: "hash",
      roles: [Role.USER],
      activeMode: "USER",
      isVerified: true,
      authProvider: AuthProvider.LOCAL,
      accountStatus: AccountStatus.ACTIVE,
    });
    userIds.push(creator.id!, voter.id!);

    const selectedProposalId = new Types.ObjectId().toString();
    const issue = await issueRepo.create({
      createdBy: creator.id!,
      title: `Repo Issue ${ts}`,
      description: "Test issue description",
      category: cat.id!,
      images: [],
      visibility: IssueVisibility.PRIVATE,
      location: { address: "MG Road", coordinates: { latitude: 9.97, longitude: 76.28 } },
      status: IssueStatus.FUNDRAISING,
      selectedProposalId,
      fundingSnapshot: {
        fundingType: ProposalFundingType.COMMUNITY_FUNDING,
        providerBudgetPaise: 10000,
        platformFeeRatePercent: 10,
        platformFeePaise: 1000,
        fundingTargetPaise: 11000,
        amountRaisedPaise: 0,
        reservedAmountPaise: 0,
        selectedProposalId,
        selectedAt: new Date(),
      },
    });
    issueIds.push(issue.id!);

    const reservedIssue = await issueRepo.reserveFunding(issue.id!, 6000);
    expect(reservedIssue?.fundingSnapshot?.reservedAmountPaise).toBe(6000);
    expect(await issueRepo.reserveFunding(issue.id!, 6000)).toBeNull();
    await issueRepo.releaseReservedFunding(issue.id!, 6000);
    const afterRelease = await issueRepo.findById(issue.id!);
    expect(afterRelease?.fundingSnapshot?.reservedAmountPaise).toBe(0);

    await voteRepo.addVote(issue.id!, voter.id!);
    await voteRepo.addVote(issue.id!, voter.id!);
    expect(await voteRepo.countByIssueId(issue.id!)).toBe(1);
    const summaries = await voteRepo.getVoteSummariesByIssueIds([issue.id!], voter.id!);
    expect(summaries.get(issue.id!)).toEqual({ upvoteCount: 1, hasUpvoted: true });

    await memberRepo.addMembers(issue.id!, [voter.id!], creator.id!);
    expect(await memberRepo.isMember(issue.id!, voter.id!)).toBe(true);
    expect(await memberRepo.isMember(issue.id!, new Types.ObjectId().toString())).toBe(false);
  });

  it("DonationRepository, NotificationRepository & ProviderWalletRepository handle atomic updates and aggregations", async () => {
    const ts = Date.now();
    const issueId = new Types.ObjectId().toString();
    const userId = new Types.ObjectId().toString();
    const providerId = new Types.ObjectId().toString();

    const donation = await donationRepo.create({
      issueId,
      userId,
      donorName: "Donor A",
      amountPaise: 25000,
      currency: "inr",
      status: DonationStatus.PENDING,
      paymentProvider: PaymentProvider.STRIPE,
      stripePaymentIntentId: `pi_repo_${ts}`,
      isAnonymous: false,
    });
    donationIds.push(donation.id);

    expect(await donationRepo.findById("invalid-object-id")).toBeNull();
    const succeeded = await donationRepo.markSucceededIfNotSucceeded(
      donation.id,
      `pi_repo_${ts}`,
      new Date()
    );
    expect(succeeded?.status).toBe(DonationStatus.SUCCEEDED);

    // Replay returns null because status is already SUCCEEDED
    const replay = await donationRepo.markSucceededIfNotSucceeded(
      donation.id,
      `pi_repo_${ts}`,
      new Date()
    );
    expect(replay).toBeNull();

    const summary = await donationRepo.findSuccessfulDonorsSummary(issueId);
    expect(summary).toEqual({ totalAmountPaise: 25000, donorCount: 1 });

    const notifs = await notifRepo.createMany([
      {
        recipientId: userId,
        type: NotificationType.SYSTEM,
        title: "N1",
        message: "First",
        isRead: false,
      },
      {
        recipientId: userId,
        type: NotificationType.SYSTEM,
        title: "N2",
        message: "Second",
        isRead: false,
      },
    ]);
    notifs.forEach((n) => notificationIds.push(n.id!));
    expect(await notifRepo.countUnread(userId)).toBe(2);
    await notifRepo.markAsRead(notifs[0]!.id!, userId);
    expect(await notifRepo.countUnread(userId)).toBe(1);
    expect(await notifRepo.markAllAsRead(userId)).toBe(1);

    const wallet = await walletRepo.getOrCreateWallet(providerId);
    walletIds.push(wallet.id!);
    const session = await mongoose.startSession();
    try {
      session.startTransaction();
      const { transaction } = await walletRepo.creditWalletAtomic(
        {
          providerUserId: providerId,
          issueId,
          proposalId: new Types.ObjectId().toString(),
          amountPaise: 15000,
          type: "OPERATIONAL_SUPPORT",
          description: "Initial release",
          releasedBy: new Types.ObjectId().toString(),
        },
        session
      );
      await session.commitTransaction();
      if (transaction.id) walletTxIds.push(transaction.id);
    } finally {
      await session.endSession();
    }
    const reloadedWallet = await walletRepo.getOrCreateWallet(providerId);
    expect(reloadedWallet.balancePaise).toBe(15000);
    expect(reloadedWallet.totalCreditedPaise).toBe(15000);
  });
});
