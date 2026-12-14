import assert from "node:assert/strict";
import path from "node:path";
import mongoose, { Types } from "mongoose";
import dotenv from "dotenv";

dotenv.config({ path: path.resolve(process.cwd(), "backend/.env") });
dotenv.config();

import { IssueStatus } from "../domain/enums/IssueStatus.ts";
import { IssueVisibility } from "../domain/enums/IssueVisibility.ts";
import { ProposalFundingType } from "../domain/enums/ProposalFundingType.ts";
import { ProposalStatus } from "../domain/enums/ProposalStatus.ts";
import { ProviderType } from "../domain/enums/ProviderType.ts";
import { NotificationType } from "../domain/enums/NotificationType.ts";
import { Role } from "../domain/enums/Role.ts";
import { AuthProvider } from "../domain/enums/AuthProvider.ts";
import { AccountStatus } from "../domain/enums/AccountStatus.ts";
import { ApplicationStatus } from "../domain/enums/ApplicationStatus.ts";
import { ProviderStatus } from "../domain/enums/ProviderStatus.ts";
import type { IStorageService } from "../application/services/IStorageService.ts";
import type { INotificationRepository } from "../domain/interface/INotificationRepository.ts";
import type { IProviderWalletRepository } from "../domain/interface/IProviderWalletRepository.ts";

import { IssueModel } from "../infrastructure/models/IssueModel.ts";
import { UserModel } from "../infrastructure/models/UserModel.ts";
import { CategoryModel } from "../infrastructure/models/CategoryModel.ts";
import { ProposalModel } from "../infrastructure/models/ProposalModel.ts";
import { ProviderWalletModel } from "../infrastructure/models/ProviderWalletModel.ts";
import { ProviderWalletTransactionModel } from "../infrastructure/models/ProviderWalletTransactionModel.ts";
import { NotificationModel } from "../infrastructure/models/NotificationModel.ts";
import { NotificationOutboxModel } from "../infrastructure/models/NotificationOutboxModel.ts";

import { IssueRepository } from "../infrastructure/repositories/IssueRepository.ts";
import { ProposalRepository } from "../infrastructure/repositories/ProposalRepository.ts";
import { ProviderWalletRepository } from "../infrastructure/repositories/ProviderWalletRepository.ts";
import { NotificationRepository } from "../infrastructure/repositories/NotificationRepository.ts";
import { UserRepository } from "../infrastructure/repositories/UserRepository.ts";
import { NotificationOutboxService } from "../application/services/NotificationOutboxService.ts";

import { ReleaseOperationalSupportUseCase } from "../application/use-cases/issue/ReleaseOperationalSupportUseCase.ts";
import { SubmitCompletionProofUseCase } from "../application/use-cases/issue/SubmitCompletionProofUseCase.ts";
import { StartWorkExecutionUseCase } from "../application/use-cases/issue/StartWorkExecutionUseCase.ts";
import { ReviewIssueCompletionUseCase } from "../application/use-cases/issue/ReviewIssueCompletionUseCase.ts";
import { GetAdminFundReleasesUseCase } from "../application/use-cases/admin/GetAdminFundReleasesUseCase.ts";
import { GetAdminProviderReleasesSummaryUseCase } from "../application/use-cases/admin/GetAdminProviderReleasesSummaryUseCase.ts";
import { GetAdminAwaitingCompletionUseCase } from "../application/use-cases/admin/GetAdminAwaitingCompletionUseCase.ts";
import { GetAdminReleaseHistoryUseCase } from "../application/use-cases/admin/GetAdminReleaseHistoryUseCase.ts";
import { authorizeRoles } from "../presentation/middlewares/roleMiddleware.ts";
import { getTodayUtcMidnight } from "../shared/utils/dateOnly.ts";
import { resolveSafeTestMongoUri } from "./helpers/janFixFundsTestHelper.ts";

class MockStorageService implements IStorageService {
    async upload() {
        return {
            key: "mock-key",
            originalName: "proof.jpg",
            mimeType: "image/jpeg",
            size: 1200,
            url: "https://example.com/proof.jpg",
        };
    }
    async getPresignedUrl(key: string) {
        return `https://cdn.example.com/${key}`;
    }
    async delete() {}
}

async function runTests() {
    console.log("=== JanFix Provider Releases Lifecycle & Wallet Tests ===");

    const mongoUri = resolveSafeTestMongoUri();

    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });
    await Promise.all([
        CategoryModel.init(),
        UserModel.init(),
        IssueModel.init(),
        ProposalModel.init(),
        ProviderWalletModel.init(),
        ProviderWalletTransactionModel.init(),
        NotificationModel.init(),
        NotificationOutboxModel.init(),
    ]);

    const issueRepo = new IssueRepository();
    const proposalRepo = new ProposalRepository();
    const walletRepo = new ProviderWalletRepository();
    const notificationRepo = new NotificationRepository();
    const userRepo = new UserRepository();
    const storageService = new MockStorageService();

    const createdCategoryIds: Types.ObjectId[] = [];
    const createdUserIds: Types.ObjectId[] = [];
    const createdIssueIds: Types.ObjectId[] = [];
    const createdProposalIds: Types.ObjectId[] = [];

    const ts = Date.now();

    try {
        // 1. Seed users, category, and test issues
        const category = await CategoryModel.create({
            name: `Parks Release Test ${ts}`,
            description: "Civic parks cleanup",
            isActive: true,
        });
        createdCategoryIds.push(category._id);

        const reporter = await UserModel.create({
            fullName: "Citizen Reporter",
            email: `reporter_rel_${ts}@test.com`,
            password: "Password123!",
            roles: [Role.USER],
            activeMode: "USER",
            isVerified: true,
            authProvider: AuthProvider.LOCAL,
            accountStatus: AccountStatus.ACTIVE,
        });

        const admin = await UserModel.create({
            fullName: "Release Admin",
            email: `admin_rel_${ts}@test.com`,
            password: "Password123!",
            roles: [Role.ADMIN],
            activeMode: "USER",
            isVerified: true,
            authProvider: AuthProvider.LOCAL,
            accountStatus: AccountStatus.ACTIVE,
        });

        const provider1 = await UserModel.create({
            fullName: "Provider One User",
            email: `provider1_rel_${ts}@test.com`,
            password: "Password123!",
            roles: [Role.USER, Role.SERVICE_PROVIDER],
            activeMode: "SERVICE_PROVIDER",
            isVerified: true,
            authProvider: AuthProvider.LOCAL,
            accountStatus: AccountStatus.ACTIVE,
            providerProfile: {
                identity: {
                    providerType: ProviderType.NGO,
                    providerName: "Green Earth NGO",
                },
                documents: {},
                workPreferences: {},
                status: {
                    applicationStatus: ApplicationStatus.APPROVED,
                    providerStatus: ProviderStatus.ACTIVE,
                    submittedAt: new Date(),
                },
            },
        });

        const provider2 = await UserModel.create({
            fullName: "Provider Two User",
            email: `provider2_rel_${ts}@test.com`,
            password: "Password123!",
            roles: [Role.USER, Role.SERVICE_PROVIDER],
            activeMode: "SERVICE_PROVIDER",
            isVerified: true,
            authProvider: AuthProvider.LOCAL,
            accountStatus: AccountStatus.ACTIVE,
            providerProfile: {
                identity: {
                    providerType: ProviderType.INDIVIDUAL,
                    providerName: "Urban Civic Works",
                },
                documents: {},
                workPreferences: {},
                status: {
                    applicationStatus: ApplicationStatus.APPROVED,
                    providerStatus: ProviderStatus.ACTIVE,
                    submittedAt: new Date(),
                },
            },
        });

        createdUserIds.push(reporter._id, admin._id, provider1._id, provider2._id);

        const futureStartDate = new Date(getTodayUtcMidnight().getTime() + 3 * 24 * 60 * 60 * 1000);

        const createCommunityIssueWithProposal = async (opts: {
            title: string;
            providerUserId: Types.ObjectId;
            status?: IssueStatus;
            opPaise?: number;
            finalPaise?: number;
            withStartDate?: boolean;
            fundingType?: ProposalFundingType;
            proposalStatus?: ProposalStatus;
            proposalIssueMismatch?: boolean;
        }) => {
            const issueId = new Types.ObjectId();
            const proposalId = new Types.ObjectId();
            const fundingType = opts.fundingType ?? ProposalFundingType.COMMUNITY_FUNDING;
            const opPaise = opts.opPaise ?? 200000; // ₹2,000
            const finalPaise = opts.finalPaise ?? 800000; // ₹8,000

            const otherIssueId = new Types.ObjectId();
            await ProposalModel.create({
                _id: proposalId,
                issueId: opts.proposalIssueMismatch ? otherIssueId : issueId,
                providerId: opts.providerUserId,
                providerType: ProviderType.NGO,
                fundingType,
                issueSnapshot: {
                    title: opts.title,
                    description: "Community civic project requiring operational support release.",
                },
                estimatedTeamSize: 5,
                estimatedDurationHours: 24,
                budgetItems: [{ heading: "Materials", amountPaise: 1000000 }],
                totalBudgetPaise: 1000000,
                executionRoadmap: [
                    {
                        heading: "Phase 1",
                        description: "Clean site",
                        startTime: "09:00",
                        endTime: "17:00",
                        order: 1,
                    },
                ],
                status: opts.proposalStatus ?? ProposalStatus.SELECTED,
                submittedAt: new Date(),
            });
            createdProposalIds.push(proposalId);

            const issueDoc = await IssueModel.create({
                _id: issueId,
                createdBy: reporter._id,
                title: opts.title,
                description: "Community civic project requiring operational support release.",
                category: category._id,
                images: [{ url: "https://example.com/issue.jpg", key: "issues/sample.jpg", mimeType: "image/jpeg", size: 1000, originalName: "sample.jpg" }],
                visibility: IssueVisibility.PUBLIC,
                location: {
                    address: "Ward 12 Central Park",
                    city: "Bengaluru",
                    locality: "Indiranagar",
                    coordinates: { latitude: 12.9716, longitude: 77.5946 },
                },
                status: opts.status ?? IssueStatus.GOAL_REACHED,
                selectedProposalId: proposalId,
                proposalSelectedAt: new Date(),
                goalReachedAt: new Date(),
                fundingSnapshot: {
                    fundingType,
                    providerBudgetPaise: 1000000,
                    platformFeeRatePercent: 5,
                    platformFeePaise: 50000,
                    fundingTargetPaise: 1050000,
                    amountRaisedPaise: 1050000,
                    operationalSupportPercent: 20,
                    finalReleasePercent: 80,
                    operationalSupportPaise: opPaise,
                    finalReleasePaise: finalPaise,
                    selectedProposalId: proposalId,
                    selectedAt: new Date(),
                },
                executionDetails: opts.withStartDate === false
                    ? {}
                    : {
                        expectedStartDate: futureStartDate,
                        expectedStartDateSubmittedAt: new Date(),
                    },
            });
            createdIssueIds.push(issueId);
            return { issue: issueDoc, proposalId };
        };

        // -------------------------------------------------------------
        // TEST 1-7: Eligible issue release, exact amount, wallet, tx, status, metadata
        // -------------------------------------------------------------
        const { issue: issue1, proposalId: prop1Id } = await createCommunityIssueWithProposal({
            title: `Public Park Cleaning ${ts}`,
            providerUserId: provider1._id,
            opPaise: 200000,
            finalPaise: 800000,
        });

        const releaseUseCase = new ReleaseOperationalSupportUseCase(
            issueRepo,
            proposalRepo,
            walletRepo,
            notificationRepo,
            userRepo
        );

        const releaseResult = await releaseUseCase.execute(issue1._id.toString(), admin._id.toString());
        assert.equal(releaseResult.issue.status, IssueStatus.PLANNED, "Issue should transition to PLANNED");
        assert.equal(releaseResult.wallet.providerUserId, provider1._id.toString(), "Wallet must use provider User._id");
        assert.equal(releaseResult.wallet.balancePaise, 200000, "Exact operationalSupportPaise must be credited");
        assert.equal(releaseResult.transaction.type, "OPERATIONAL_SUPPORT");
        assert.equal(releaseResult.transaction.direction, "CREDIT");
        assert.equal(releaseResult.transaction.status, "COMPLETED");
        assert.equal(releaseResult.transaction.amountPaise, 200000);
        assert.equal(releaseResult.transaction.issueId, issue1._id.toString());
        assert.equal(releaseResult.transaction.proposalId, prop1Id.toString());
        assert.equal(releaseResult.transaction.releasedBy, admin._id.toString());

        const reloadedIssue1 = await IssueModel.findById(issue1._id).lean();
        assert(reloadedIssue1?.fundingSnapshot?.operationalSupportReleasedAt, "operationalSupportReleasedAt must be saved");
        assert.equal(
            reloadedIssue1?.fundingSnapshot?.operationalSupportReleasedBy?.toString(),
            admin._id.toString(),
            "operationalSupportReleasedBy must be saved"
        );
        assert(reloadedIssue1?.executionDetails?.plannedAt, "plannedAt must be saved");
        assert(reloadedIssue1?.executionDetails?.expectedStartDate, "expectedStartDate must remain preserved");
        assert.equal(reloadedIssue1?.fundingSnapshot?.finalReleasePaise, 800000, "finalReleasePaise must not be altered");

        const notif1 = await NotificationModel.findOne({
            recipientId: provider1._id,
            issueId: issue1._id,
            type: NotificationType.OPERATIONAL_SUPPORT_RELEASED,
        }).lean();
        assert(notif1, "Provider notification must be created after operational support release");
        assert.equal(notif1.title, "Operational Support Released");
        console.log("  ✓ Tests 1-7: Eligible release, exact wallet credit, tx, PLANNED transition & metadata verified");

        // -------------------------------------------------------------
        // TEST 8: Second release attempt rejected with 409 Conflict
        // -------------------------------------------------------------
        await assert.rejects(
            () => releaseUseCase.execute(issue1._id.toString(), admin._id.toString()),
            (err: unknown) => {
                const status = (err as { statusCode?: number }).statusCode;
                assert.equal(status, 409);
                return true;
            },
            "Duplicate release attempt must be rejected with 409"
        );
        const walletAfterDup = await ProviderWalletModel.findOne({ providerUserId: provider1._id }).lean();
        assert.equal(walletAfterDup?.balancePaise, 200000, "Wallet balance must not increment twice");
        console.log("  ✓ Test 8: Second release attempt rejected without double credit");

        // -------------------------------------------------------------
        // TEST 9: Concurrent release requests cannot create duplicate credits
        // -------------------------------------------------------------
        const { issue: concurrentIssue } = await createCommunityIssueWithProposal({
            title: `Concurrent Drainage Repair ${ts}`,
            providerUserId: provider2._id,
            opPaise: 150000,
            finalPaise: 600000,
        });

        const concurrentResults = await Promise.allSettled([
            releaseUseCase.execute(concurrentIssue._id.toString(), admin._id.toString()),
            releaseUseCase.execute(concurrentIssue._id.toString(), admin._id.toString()),
        ]);
        const fulfilledCount = concurrentResults.filter((r) => r.status === "fulfilled").length;
        const rejectedCount = concurrentResults.filter((r) => r.status === "rejected").length;
        assert.equal(fulfilledCount, 1, "Exactly one concurrent release must succeed");
        assert.equal(rejectedCount, 1, "Exactly one concurrent release must fail");

        const concurrentTxs = await ProviderWalletTransactionModel.find({
            issueId: concurrentIssue._id,
            type: "OPERATIONAL_SUPPORT",
        }).lean();
        assert.equal(concurrentTxs.length, 1, "Only one OPERATIONAL_SUPPORT transaction may exist");
        const p2Wallet = await ProviderWalletModel.findOne({ providerUserId: provider2._id }).lean();
        assert.equal(p2Wallet?.balancePaise, 150000, "Concurrent release must increment wallet exactly once");
        console.log("  ✓ Test 9: Concurrent release race protection verified");

        // -------------------------------------------------------------
        // TEST 10-12: Wrong provider/proposal, NGO own-funded, invalid/zero amount
        // -------------------------------------------------------------
        const { issue: mismatchedIssue } = await createCommunityIssueWithProposal({
            title: `Mismatched Proposal ${ts}`,
            providerUserId: provider1._id,
            proposalIssueMismatch: true,
        });
        await assert.rejects(
            () => releaseUseCase.execute(mismatchedIssue._id.toString(), admin._id.toString()),
            /does not belong to this issue/i
        );

        const { issue: ngoIssue } = await createCommunityIssueWithProposal({
            title: `NGO Self Funded ${ts}`,
            providerUserId: provider1._id,
            fundingType: ProposalFundingType.NGO_OWN_FUNDING,
            status: IssueStatus.GOAL_REACHED,
        });
        await assert.rejects(
            () => releaseUseCase.execute(ngoIssue._id.toString(), admin._id.toString()),
            /only applicable to community-funded/i
        );

        const getReadyUseCase = new GetAdminFundReleasesUseCase(issueRepo, storageService);
        const readyQueueCheck = await getReadyUseCase.execute(1, 50, { search: String(ts) });
        assert(
            !readyQueueCheck.items.some((i) => i.id === ngoIssue._id.toString()),
            "NGO own-funded issue must never enter Ready to Release queue"
        );
        assert(
            !readyQueueCheck.items.some((i) => i.id === issue1._id.toString()),
            "Already released issue must disappear from Ready to Release queue"
        );

        const { issue: zeroAmountIssue } = await createCommunityIssueWithProposal({
            title: `Zero Amount Issue ${ts}`,
            providerUserId: provider1._id,
            opPaise: 0,
        });
        await assert.rejects(
            () => releaseUseCase.execute(zeroAmountIssue._id.toString(), admin._id.toString()),
            /Invalid operational support amount/i
        );
        console.log("  ✓ Tests 10-12: Mismatched proposal, NGO own-funded exclusion & invalid/zero amount verified");

        // -------------------------------------------------------------
        // TEST 13-14: Transaction rollback when wallet update or post-tx step fails
        // -------------------------------------------------------------
        const { issue: rollbackIssue } = await createCommunityIssueWithProposal({
            title: `Rollback Safety Issue ${ts}`,
            providerUserId: provider1._id,
            opPaise: 125000,
        });

        const failingWalletRepo: IProviderWalletRepository = {
            getOrCreateWallet: (id, session) => walletRepo.getOrCreateWallet(id, session),
            hasTransactionForIssue: (id, type) => walletRepo.hasTransactionForIssue(id, type),
            getTransactionsByProvider: (id, p, l) => walletRepo.getTransactionsByProvider(id, p, l),
            findAdminReleaseHistory: (p, l, f) => walletRepo.findAdminReleaseHistory(p, l, f),
            getAdminReleaseTotals: () => walletRepo.getAdminReleaseTotals(),
            creditWalletAtomic: async (input, session) => {
                // Simulate inserting transaction inside session, then failing before wallet increment completes
                await ProviderWalletTransactionModel.create(
                    [
                        {
                            providerUserId: new Types.ObjectId(input.providerUserId),
                            issueId: new Types.ObjectId(input.issueId),
                            proposalId: new Types.ObjectId(input.proposalId),
                            type: input.type,
                            direction: "CREDIT",
                            amountPaise: input.amountPaise,
                            status: "COMPLETED",
                            description: input.description,
                            releasedBy: new Types.ObjectId(input.releasedBy),
                        },
                    ],
                    { session }
                );
                throw new Error("Simulated wallet balance update failure");
            },
        };

        const failingReleaseUseCase = new ReleaseOperationalSupportUseCase(
            issueRepo,
            proposalRepo,
            failingWalletRepo,
            notificationRepo,
            userRepo
        );

        await assert.rejects(
            () => failingReleaseUseCase.execute(rollbackIssue._id.toString(), admin._id.toString()),
            /Simulated wallet balance update failure/
        );

        const rollbackIssueAfter = await IssueModel.findById(rollbackIssue._id).lean();
        assert.equal(rollbackIssueAfter?.status, IssueStatus.GOAL_REACHED, "Issue status must roll back to GOAL_REACHED");
        assert.equal(rollbackIssueAfter?.fundingSnapshot?.operationalSupportReleasedAt, undefined, "Release timestamp must roll back");
        const rollbackTxCount = await ProviderWalletTransactionModel.countDocuments({ issueId: rollbackIssue._id });
        assert.equal(rollbackTxCount, 0, "Wallet transaction inside aborted session must roll back");
        const p1WalletAfterRollback = await ProviderWalletModel.findOne({ providerUserId: provider1._id }).lean();
        assert.equal(p1WalletAfterRollback?.balancePaise, 200000, "Provider 1 wallet balance must remain unchanged after rollback");
        console.log("  ✓ Tests 13-14: MongoDB transaction rollback for issue, transaction & wallet verified");

        // -------------------------------------------------------------
        // TEST 15: Notification failure does not undo committed release
        // -------------------------------------------------------------
        const failingNotifRepo: INotificationRepository = {
            create: async () => {
                throw new Error("Simulated transient notification error");
            },
            createMany: async () => [],
            findByRecipientPaginated: () => notificationRepo.findByRecipientPaginated("", 1, 10),
            countUnread: () => notificationRepo.countUnread(""),
            markAsRead: () => notificationRepo.markAsRead("", ""),
            markAllAsRead: () => notificationRepo.markAllAsRead(""),
            existsForRecipientIssueAndType: () => Promise.resolve(false),
        };

        const notifFailReleaseUseCase = new ReleaseOperationalSupportUseCase(
            issueRepo,
            proposalRepo,
            walletRepo,
            failingNotifRepo,
            userRepo
        );

        const notifFailResult = await notifFailReleaseUseCase.execute(
            rollbackIssue._id.toString(),
            admin._id.toString()
        );
        assert.equal(notifFailResult.issue.status, IssueStatus.PLANNED, "Release must commit even if notification fails");
        const outboxEntry = await NotificationOutboxModel.findOne({
            dedupeKey: `OPERATIONAL_SUPPORT_RELEASED:${rollbackIssue._id.toString()}:${provider1._id.toString()}`,
        }).lean();
        assert(outboxEntry, "Failed notification must be persisted to NotificationOutboxModel");
        assert.equal(outboxEntry.status, "PENDING");

        // Recover via outbox worker (fast-forward nextAttemptAt for immediate test verification)
        await NotificationOutboxModel.updateOne(
            { _id: outboxEntry._id },
            { $set: { nextAttemptAt: new Date(Date.now() - 1000) } }
        );
        const realOutboxService = new NotificationOutboxService(notificationRepo);
        const processed = await realOutboxService.processPending(20);
        assert(processed.sent >= 1, "Outbox worker should deliver queued notification");
        console.log("  ✓ Test 15: Notification failure isolation & outbox recovery verified");

        // -------------------------------------------------------------
        // TEST 16-18: Completion proof submission, approval -> RESOLVED + final release credit, duplicate guard
        // -------------------------------------------------------------
        const scheduledCompletionNow = new Date(futureStartDate.getTime() + 12 * 60 * 60 * 1000); // 17:30 IST >= 17:00 IST end time
        const startWorkUseCase = new StartWorkExecutionUseCase(
            issueRepo,
            proposalRepo,
            notificationRepo,
            userRepo
        );
        await startWorkUseCase.execute({
            issueId: issue1._id.toString(),
            providerUserId: provider1._id.toString(),
            serverNow: scheduledCompletionNow,
        });

        const submitCompletionUseCase = new SubmitCompletionProofUseCase(
            issueRepo,
            proposalRepo,
            notificationRepo,
            userRepo
        );
        await submitCompletionUseCase.execute(
            issue1._id.toString(),
            provider1._id.toString(),
            [
                {
                    key: "completion/proof1.jpg",
                    url: "https://example.com/proof1.jpg",
                    mimeType: "image/jpeg",
                    size: 2048,
                    originalName: "proof1.jpg",
                },
            ],
            {
                description: "Park cleanup and final restoration completed.",
                serverNow: scheduledCompletionNow,
            }
        );

        // Verify Awaiting Completion queue shows pending proof before approval
        const getAwaitingUseCase = new GetAdminAwaitingCompletionUseCase(issueRepo, storageService);
        const awaitingBeforeApproval = await getAwaitingUseCase.execute(1, 20, {
            search: String(ts),
            completionStatus: "PENDING",
        });
        assert(
            awaitingBeforeApproval.items.some(
                (i) =>
                    i.id === issue1._id.toString() &&
                    i.operationalSupportTransaction?.amountPaise === 200000 &&
                    i.executionDetails?.completionStatus === "PENDING"
            ),
            "Awaiting Completion must show issue1 with PENDING completion proof and operational tx"
        );

        const reviewCompletionUseCase = new ReviewIssueCompletionUseCase(
            issueRepo,
            proposalRepo,
            walletRepo,
            notificationRepo
        );
        const approvedIssue = await reviewCompletionUseCase.execute({
            issueId: issue1._id.toString(),
            adminUserId: admin._id.toString(),
            decision: "APPROVE",
        });
        assert.equal(approvedIssue.status, IssueStatus.RESOLVED);

        const p1WalletFinal = await ProviderWalletModel.findOne({ providerUserId: provider1._id }).lean();
        // issue1 op (200000) + rollbackIssue op (125000) + issue1 final (800000) = 1125000
        assert.equal(p1WalletFinal?.balancePaise, 1125000, "Final completion release must credit exact finalReleasePaise");

        await assert.rejects(
            () =>
                reviewCompletionUseCase.execute({
                    issueId: issue1._id.toString(),
                    adminUserId: admin._id.toString(),
                    decision: "APPROVE",
                }),
            /PLANNED status/i,
            "Completion release cannot happen twice"
        );
        console.log("  ✓ Tests 16-18: Completion approval, final release credit & duplicate protection verified");

        // -------------------------------------------------------------
        // TEST 19: Release History pagination, filters & Summary aggregation
        // -------------------------------------------------------------
        const getSummaryUseCase = new GetAdminProviderReleasesSummaryUseCase(issueRepo, walletRepo);
        const summary = await getSummaryUseCase.execute();
        assert(summary.awaitingCompletionCount >= 2, "Summary awaitingCompletionCount must include concurrentIssue and rollbackIssue");
        assert(summary.totalReleasedPaise >= 1275000, "Summary totalReleasedPaise must include all wallet credits");
        assert(summary.totalTransactionsCount >= 4);

        const getHistoryUseCase = new GetAdminReleaseHistoryUseCase(walletRepo);
        const opHistory = await getHistoryUseCase.execute(1, 2, {
            search: "Green Earth NGO",
            type: "OPERATIONAL_SUPPORT",
        });
        assert.equal(opHistory.items.length, 2, "Pagination pageSize=2 should return 2 operational transactions");
        assert(
            opHistory.items.every((tx) => tx.type === "OPERATIONAL_SUPPORT" && tx.provider.displayName === "Green Earth NGO"),
            "History filter must match type and provider name"
        );

        const compHistory = await getHistoryUseCase.execute(1, 10, {
            search: `Public Park Cleaning ${ts}`,
            type: "COMPLETION_RELEASE",
        });
        assert.equal(compHistory.items.length, 1);
        assert.equal(compHistory.items[0]?.amountPaise, 800000);
        assert.equal(compHistory.items[0]?.releasedBy.fullName, "Release Admin");
        console.log("  ✓ Test 19: Summary aggregation, Release History pagination & filters verified");

        // -------------------------------------------------------------
        // TEST 20: Admin authorization middleware enforcement
        // -------------------------------------------------------------
        const adminGuard = authorizeRoles(Role.ADMIN);

        assert.throws(
            () => {
                adminGuard(
                    { user: { userId: provider1._id.toString(), roles: [Role.USER, Role.SERVICE_PROVIDER] } } as never,
                    {} as never,
                    () => {}
                );
            },
            (err: unknown) => (err as { statusCode?: number }).statusCode === 403,
            "Non-admin user must be denied with 403"
        );

        let adminAllowed = false;
        adminGuard(
            { user: { userId: admin._id.toString(), roles: [Role.ADMIN] } } as never,
            {} as never,
            () => {
                adminAllowed = true;
            }
        );
        assert.equal(adminAllowed, true, "Admin role must be authorized");
        console.log("  ✓ Test 20: Admin authorization middleware verified");

        console.log("\nALL PROVIDER RELEASES LIFECYCLE TESTS PASSED!");
    } finally {
        if (createdIssueIds.length > 0) {
            await Promise.all([
                ProviderWalletTransactionModel.deleteMany({ issueId: { $in: createdIssueIds } }),
                NotificationModel.deleteMany({ issueId: { $in: createdIssueIds } }),
                NotificationOutboxModel.deleteMany({ issueId: { $in: createdIssueIds } }),
                IssueModel.deleteMany({ _id: { $in: createdIssueIds } }),
            ]);
        }
        if (createdProposalIds.length > 0) {
            await ProposalModel.deleteMany({ _id: { $in: createdProposalIds } });
        }
        if (createdUserIds.length > 0) {
            await ProviderWalletModel.deleteMany({ providerUserId: { $in: createdUserIds } });
            await UserModel.deleteMany({ _id: { $in: createdUserIds } });
        }
        if (createdCategoryIds.length > 0) {
            await CategoryModel.deleteMany({ _id: { $in: createdCategoryIds } });
        }
        await mongoose.disconnect();
    }
}

runTests().catch((err) => {
    console.error("TEST FAILED:", err);
    process.exit(1);
});
