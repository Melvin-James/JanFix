import assert from "node:assert/strict";
import path from "node:path";
import mongoose, { Types } from "mongoose";
import dotenv from "dotenv";
import type Stripe from "stripe";
import type { Request, Response, NextFunction } from "express";

dotenv.config({ path: path.resolve(process.cwd(), "backend/.env") });
dotenv.config();

import { IssueStatus } from "../domain/enums/IssueStatus.ts";
import { IssueVisibility } from "../domain/enums/IssueVisibility.ts";
import { ProposalFundingType } from "../domain/enums/ProposalFundingType.ts";
import { ProposalStatus } from "../domain/enums/ProposalStatus.ts";
import { ProviderType } from "../domain/enums/ProviderType.ts";
import { DonationStatus } from "../domain/enums/DonationStatus.ts";
import { Role } from "../domain/enums/Role.ts";
import { AuthProvider } from "../domain/enums/AuthProvider.ts";
import { AccountStatus } from "../domain/enums/AccountStatus.ts";
import { ApplicationStatus } from "../domain/enums/ApplicationStatus.ts";
import { ProviderStatus } from "../domain/enums/ProviderStatus.ts";

import { CategoryModel } from "../infrastructure/models/CategoryModel.ts";
import { UserModel } from "../infrastructure/models/UserModel.ts";
import { IssueModel } from "../infrastructure/models/IssueModel.ts";
import { ProposalModel } from "../infrastructure/models/ProposalModel.ts";
import { DonationModel } from "../infrastructure/models/DonationModel.ts";
import { NotificationModel } from "../infrastructure/models/NotificationModel.ts";
import { NotificationOutboxModel } from "../infrastructure/models/NotificationOutboxModel.ts";
import { JanFixFundsTransactionModel } from "../infrastructure/models/JanFixFundsTransactionModel.ts";
import { ProviderWalletModel } from "../infrastructure/models/ProviderWalletModel.ts";
import { ProviderWalletTransactionModel } from "../infrastructure/models/ProviderWalletTransactionModel.ts";
import { FundReleaseConfigurationModel } from "../infrastructure/models/FundReleaseConfigurationModel.ts";

import { IssueRepository } from "../infrastructure/repositories/IssueRepository.ts";
import { ProposalRepository } from "../infrastructure/repositories/ProposalRepository.ts";
import { DonationRepository } from "../infrastructure/repositories/DonationRepository.ts";
import { NotificationRepository } from "../infrastructure/repositories/NotificationRepository.ts";
import { UserRepository } from "../infrastructure/repositories/UserRepository.ts";
import { JanFixFundsRepository } from "../infrastructure/repositories/JanFixFundsRepository.ts";
import { ProviderWalletRepository } from "../infrastructure/repositories/ProviderWalletRepository.ts";
import { StripeService, type CreatePaymentIntentParams } from "../infrastructure/services/StripeService.ts";

import { HandleStripeWebhookUseCase } from "../application/use-cases/donation/HandleStripeWebhookUseCase.ts";
import { SubmitExpectedStartDateUseCase } from "../application/use-cases/issue/SubmitExpectedStartDateUseCase.ts";
import { ReleaseOperationalSupportUseCase } from "../application/use-cases/issue/ReleaseOperationalSupportUseCase.ts";
import { StartWorkExecutionUseCase } from "../application/use-cases/issue/StartWorkExecutionUseCase.ts";
import { SubmitCompletionProofUseCase } from "../application/use-cases/issue/SubmitCompletionProofUseCase.ts";
import { ReviewIssueCompletionUseCase } from "../application/use-cases/issue/ReviewIssueCompletionUseCase.ts";

import { GetProviderRevenueOverviewUseCase } from "../application/use-cases/provider/GetProviderRevenueOverviewUseCase.ts";
import { GetProviderProjectFinancialsUseCase } from "../application/use-cases/provider/GetProviderProjectFinancialsUseCase.ts";
import { GetProviderProjectFinancialDetailUseCase } from "../application/use-cases/provider/GetProviderProjectFinancialDetailUseCase.ts";
import { GetAdminPlatformRevenueOverviewUseCase } from "../application/use-cases/admin/GetAdminPlatformRevenueOverviewUseCase.ts";
import { GetAdminRevenueIssuesUseCase } from "../application/use-cases/admin/GetAdminRevenueIssuesUseCase.ts";
import { GetAdminRevenueIssueDetailUseCase } from "../application/use-cases/admin/GetAdminRevenueIssueDetailUseCase.ts";
import { GetAdminProviderFinanceOverviewUseCase } from "../application/use-cases/admin/GetAdminProviderFinanceOverviewUseCase.ts";
import { GetAdminProviderFinanceDetailUseCase } from "../application/use-cases/admin/GetAdminProviderFinanceDetailUseCase.ts";

import { ProviderRevenueController } from "../presentation/controllers/provider/ProviderRevenueController.ts";
import { AdminRevenueController } from "../presentation/controllers/admin/AdminRevenueController.ts";
import { IssueExecutionController } from "../presentation/controllers/issue/IssueExecutionController.ts";

import {
    classifyIssueFeeRecognition,
    computeProjectReleaseState,
    reconcileProviderWallet,
    resolveKolkataDateRange,
    toKolkataMonthKey,
} from "../shared/utils/financialReporting.ts";
import { formatUtcDateOnly, getTodayUtcMidnight } from "../shared/utils/dateOnly.ts";
import { cleanupTestJanFixFundsLedger, resolveSafeTestMongoUri } from "./helpers/janFixFundsTestHelper.ts";

class MockStripeService extends StripeService {
    private _eventMap = new Map<string, Stripe.Event>();

    override async createPaymentIntent(params: CreatePaymentIntentParams): Promise<Stripe.PaymentIntent> {
        return { id: `pi_mock_${Date.now()}`, amount: params.amountPaise } as unknown as Stripe.PaymentIntent;
    }

    registerMockEvent(signature: string, event: Stripe.Event) {
        this._eventMap.set(signature, event);
    }

    override constructWebhookEvent(payload: Buffer | string, signature: string): Stripe.Event {
        if (this._eventMap.has(signature)) {
            return this._eventMap.get(signature)!;
        }
        return JSON.parse(typeof payload === "string" ? payload : payload.toString("utf8")) as Stripe.Event;
    }
}

function createMockResponse() {
    let statusCode = 200;
    let body: unknown = null;
    const res = {
        status(code: number) {
            statusCode = code;
            return res;
        },
        json(payload: unknown) {
            body = payload;
            return res;
        },
    } as unknown as Response;
    return {
        res,
        getStatus: () => statusCode,
        getBody: () => body as Record<string, unknown>,
    };
}

async function runTests() {
    console.log("=== Financial Architecture, Revenue & Reconciliation Tests ===");

    // ------------------------------------------------------------------
    // Part A: Pure Financial Helpers & Asia/Kolkata Calculation Tests
    // ------------------------------------------------------------------
    {
        // IST (+05:30) date boundaries: 2026-12-01 IST starts 2026-11-30T18:30:00.000Z
        const customRange = resolveKolkataDateRange({
            rangePreset: "CUSTOM",
            startDate: "2026-12-01",
            endDate: "2026-12-01",
        });
        assert.equal(customRange.startDate?.toISOString(), "2026-11-30T18:30:00.000Z");
        assert.equal(customRange.endDate?.toISOString(), "2026-12-01T18:29:59.999Z");

        // 2026-11-30T20:00:00Z is 2026-12-01T01:30:00 IST -> December 2026 in IST
        const istMonth = toKolkataMonthKey(new Date("2026-11-30T20:00:00.000Z"));
        assert.equal(istMonth, "2026-12");

        // Classification across lifecycle states
        assert.equal(classifyIssueFeeRecognition(IssueStatus.FUNDRAISING, ProposalFundingType.COMMUNITY_FUNDING), "POTENTIAL");
        assert.equal(classifyIssueFeeRecognition(IssueStatus.GOAL_REACHED, ProposalFundingType.COMMUNITY_FUNDING), "EARNED");
        assert.equal(classifyIssueFeeRecognition(IssueStatus.PLANNED, ProposalFundingType.COMMUNITY_FUNDING), "EARNED");
        assert.equal(classifyIssueFeeRecognition(IssueStatus.RESOLVED, ProposalFundingType.COMMUNITY_FUNDING), "EARNED");
        assert.equal(classifyIssueFeeRecognition(IssueStatus.ONGOING, ProposalFundingType.COMMUNITY_FUNDING), "EARNED");
        assert.equal(classifyIssueFeeRecognition(IssueStatus.COMPLETED, ProposalFundingType.COMMUNITY_FUNDING), "EARNED");
        assert.equal(classifyIssueFeeRecognition(IssueStatus.RESOLVED, ProposalFundingType.NGO_OWN_FUNDING), "NOT_APPLICABLE");

        // Reconciliation helper detects imbalance without auto-mutating
        const recon = reconcileProviderWallet({
            storedBalancePaise: 500000,
            storedTotalCreditedPaise: 500000,
            completedCreditsPaise: 200000,
            completedDebitsPaise: 0,
        });
        assert.equal(recon.isReconciled, false);
        assert.equal(recon.discrepancyPaise, 300000);
        assert.equal(recon.expectedBalancePaise, 200000);
        assert.ok(recon.warnings.length >= 1);

        // Missing completion credit anomaly on RESOLVED community project
        const anomalyState = computeProjectReleaseState({
            status: IssueStatus.RESOLVED,
            fundingSnapshot: {
                fundingType: ProposalFundingType.COMMUNITY_FUNDING,
                providerBudgetPaise: 1000000,
                platformFeeRatePercent: 5,
                platformFeePaise: 50000,
                fundingTargetPaise: 1050000,
                amountRaisedPaise: 1050000,
                reservedAmountPaise: 1050000,
                operationalSupportPercent: 20,
                finalReleasePercent: 80,
                operationalSupportPaise: 200000,
                finalReleasePaise: 800000,
                selectedProposalId: new Types.ObjectId().toString(),
                selectedAt: new Date(),
            },
            completedOperationalPaise: 200000,
            completedCompletionPaise: 0,
        });
        assert.ok(anomalyState.reconciliationWarnings.length >= 1);
        assert.equal(anomalyState.completionStage, "ANOMALY_MISSING_CREDIT");
        assert.equal(anomalyState.remainingTotalPaise, 800000);
        console.log("  ✓ Pure financial helpers, Asia/Kolkata buckets & reconciliation logic verified");
    }

    if (!process.env.TEST_MONGO_URI && process.env.MONGO_URI) {
        process.env.TEST_MONGO_URI = process.env.MONGO_URI.replace(
            /\/([^/?]+)(\?|$)/,
            "/JanFixTest$2"
        );
    }
    const mongoUri = resolveSafeTestMongoUri();
    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });
    assert.notEqual(
        mongoose.connection.name,
        "JanFix",
        "Tests must run against isolated JanFixTest database, never shared JanFix DB"
    );
    await Promise.all([
        CategoryModel.init(),
        UserModel.init(),
        IssueModel.init(),
        ProposalModel.init(),
        DonationModel.init(),
        NotificationModel.init(),
        NotificationOutboxModel.init(),
        JanFixFundsTransactionModel.init(),
        ProviderWalletModel.init(),
        ProviderWalletTransactionModel.init(),
        FundReleaseConfigurationModel.init(),
    ]);

    const issueRepo = new IssueRepository();
    const proposalRepo = new ProposalRepository();
    const donationRepo = new DonationRepository();
    const notificationRepo = new NotificationRepository();
    const userRepo = new UserRepository();
    const fundsRepo = new JanFixFundsRepository();
    const walletRepo = new ProviderWalletRepository();
    const stripeService = new MockStripeService();

    const webhookUseCase = new HandleStripeWebhookUseCase(
        donationRepo,
        issueRepo,
        stripeService,
        fundsRepo,
        proposalRepo,
        notificationRepo
    );
    const submitStartDateUseCase = new SubmitExpectedStartDateUseCase(
        issueRepo,
        proposalRepo,
        notificationRepo,
        userRepo
    );
    const releaseOpUseCase = new ReleaseOperationalSupportUseCase(
        issueRepo,
        proposalRepo,
        walletRepo,
        notificationRepo,
        userRepo
    );
    const startWorkUseCase = new StartWorkExecutionUseCase(
        issueRepo,
        proposalRepo,
        notificationRepo,
        userRepo
    );
    const submitProofUseCase = new SubmitCompletionProofUseCase(
        issueRepo,
        proposalRepo,
        notificationRepo,
        userRepo
    );
    const reviewCompletionUseCase = new ReviewIssueCompletionUseCase(
        issueRepo,
        proposalRepo,
        walletRepo,
        notificationRepo
    );

    const providerOverviewUseCase = new GetProviderRevenueOverviewUseCase(walletRepo);
    const providerProjectsUseCase = new GetProviderProjectFinancialsUseCase();
    const providerProjectDetailUseCase = new GetProviderProjectFinancialDetailUseCase();
    const adminOverviewUseCase = new GetAdminPlatformRevenueOverviewUseCase(walletRepo);
    const adminIssuesUseCase = new GetAdminRevenueIssuesUseCase();
    const adminIssueDetailUseCase = new GetAdminRevenueIssueDetailUseCase();
    const adminProvidersUseCase = new GetAdminProviderFinanceOverviewUseCase();
    const adminProviderDetailUseCase = new GetAdminProviderFinanceDetailUseCase(walletRepo);

    const providerRevenueController = new ProviderRevenueController();
    const adminRevenueController = new AdminRevenueController();
    const issueExecutionController = new IssueExecutionController();

    const createdCategoryIds: Types.ObjectId[] = [];
    const createdUserIds: Types.ObjectId[] = [];
    const createdIssueIds: Types.ObjectId[] = [];
    const createdProposalIds: Types.ObjectId[] = [];
    const createdDonationIds: Types.ObjectId[] = [];
    const createdConfigIds: Types.ObjectId[] = [];

    const ts = Date.now();
    const uniqueTag = `RevTest_${ts}`;

    try {
        const baselineAdminOverview = await adminOverviewUseCase.execute({ rangePreset: "ALL_TIME" });

        const category = await CategoryModel.create({
            name: `${uniqueTag}_Cat`,
            description: "Revenue test category",
            isActive: true,
        });
        createdCategoryIds.push(category._id);

        const reporter = await UserModel.create({
            fullName: "Revenue Reporter",
            email: `rev_rep_${ts}@test.com`,
            password: "Password123!",
            roles: [Role.USER],
            activeMode: "USER",
            isVerified: true,
            authProvider: AuthProvider.LOCAL,
            accountStatus: AccountStatus.ACTIVE,
        });
        const donor = await UserModel.create({
            fullName: "Revenue Donor",
            email: `rev_donor_${ts}@test.com`,
            password: "Password123!",
            roles: [Role.USER],
            activeMode: "USER",
            isVerified: true,
            authProvider: AuthProvider.LOCAL,
            accountStatus: AccountStatus.ACTIVE,
        });
        const admin = await UserModel.create({
            fullName: "Revenue Admin",
            email: `rev_admin_${ts}@test.com`,
            password: "Password123!",
            roles: [Role.ADMIN],
            activeMode: "USER",
            isVerified: true,
            authProvider: AuthProvider.LOCAL,
            accountStatus: AccountStatus.ACTIVE,
        });
        const provider1 = await UserModel.create({
            fullName: "Provider Alpha",
            email: `rev_p1_${ts}@test.com`,
            password: "Password123!",
            roles: [Role.USER, Role.SERVICE_PROVIDER],
            activeMode: "SERVICE_PROVIDER",
            isVerified: true,
            authProvider: AuthProvider.LOCAL,
            accountStatus: AccountStatus.ACTIVE,
            providerProfile: {
                identity: {
                    providerName: `AlphaCivic_${ts}`,
                    providerType: ProviderType.NGO,
                },
                documents: {},
                workPreferences: {},
                status: {
                    applicationStatus: ApplicationStatus.APPROVED,
                    providerStatus: ProviderStatus.ACTIVE,
                    submittedAt: new Date(),
                    reviewedAt: new Date(),
                },
            },
        });
        const provider2 = await UserModel.create({
            fullName: "Provider Beta",
            email: `rev_p2_${ts}@test.com`,
            password: "Password123!",
            roles: [Role.USER, Role.SERVICE_PROVIDER],
            activeMode: "SERVICE_PROVIDER",
            isVerified: true,
            authProvider: AuthProvider.LOCAL,
            accountStatus: AccountStatus.ACTIVE,
            providerProfile: {
                identity: {
                    providerName: `BetaWorks_${ts}`,
                    providerType: ProviderType.VOLUNTEER_GROUP,
                },
                documents: {},
                workPreferences: {},
                status: {
                    applicationStatus: ApplicationStatus.APPROVED,
                    providerStatus: ProviderStatus.ACTIVE,
                    submittedAt: new Date(),
                    reviewedAt: new Date(),
                },
            },
        });
        createdUserIds.push(reporter._id, donor._id, admin._id, provider1._id, provider2._id);

        // ==================================================================
        // SCENARIO 1: End-to-End Exact ₹10,000 Budget Reconciliation
        //   Provider budget: ₹10,000 (1,000,000 paise)
        //   5% Platform fee: ₹500    (50,000 paise)
        //   Funding target : ₹10,500 (1,050,000 paise)
        //   20% Op support : ₹2,000  (200,000 paise)
        //   80% Comp rel   : ₹8,000  (800,000 paise)
        // ==================================================================
        const issue1Id = new Types.ObjectId();
        const prop1Id = new Types.ObjectId();
        createdIssueIds.push(issue1Id);
        createdProposalIds.push(prop1Id);

        await ProposalModel.create({
            _id: prop1Id,
            issueId: issue1Id,
            providerId: provider1._id,
            providerType: ProviderType.NGO,
            status: ProposalStatus.SELECTED,
            fundingType: ProposalFundingType.COMMUNITY_FUNDING,
            issueSnapshot: { title: `${uniqueTag}_Community10k`, description: "Park cleanup" },
            estimatedTeamSize: 4,
            estimatedDurationHours: 8,
            budgetItems: [{ heading: "Labor & Tools", amountPaise: 1000000 }],
            totalBudgetPaise: 1000000,
            executionRoadmap: [
                { heading: "Clean", description: "Park sweep", startTime: "09:00", endTime: "17:00", order: 0 },
            ],
            submittedAt: new Date(),
        });

        await IssueModel.create({
            _id: issue1Id,
            createdBy: reporter._id,
            title: `${uniqueTag}_Community10k`,
            description: "Community project ₹10,000 budget + ₹500 fee",
            category: category._id,
            images: [],
            visibility: IssueVisibility.PUBLIC,
            location: { address: "MG Road", city: "Kochi", coordinates: { latitude: 9.93, longitude: 76.26 } },
            status: IssueStatus.FUNDRAISING,
            selectedProposalId: prop1Id,
            proposalSelectedAt: new Date(),
            fundingSnapshot: {
                fundingType: ProposalFundingType.COMMUNITY_FUNDING,
                providerBudgetPaise: 1000000,
                platformFeeRatePercent: 5,
                platformFeePaise: 50000,
                fundingTargetPaise: 1050000,
                amountRaisedPaise: 0,
                reservedAmountPaise: 1050000,
                operationalSupportPercent: 20,
                finalReleasePercent: 80,
                operationalSupportPaise: 200000,
                finalReleasePaise: 800000,
                selectedProposalId: prop1Id,
                selectedAt: new Date(),
            },
        });

        // Two SUCCEEDED donations reaching ₹10,500 target (450,000 + 600,000)
        const donAmounts = [450000, 600000] as const;
        for (let i = 0; i < donAmounts.length; i++) {
            const amountPaise = donAmounts[i]!;
            const dId = new Types.ObjectId();
            const pi = `pi_rev_${ts}_${i}`;
            createdDonationIds.push(dId);
            await DonationModel.create({
                _id: dId,
                issueId: issue1Id,
                userId: donor._id,
                donorName: "Revenue Donor",
                amountPaise,
                currency: "inr",
                status: DonationStatus.PENDING,
                stripePaymentIntentId: pi,
            });
            const sig = `sig_rev_${ts}_${i}`;
            stripeService.registerMockEvent(sig, {
                id: `evt_rev_${ts}_${i}`,
                type: "payment_intent.succeeded",
                data: {
                    object: {
                        id: pi,
                        amount: amountPaise,
                        currency: "inr",
                        created: Math.floor(Date.now() / 1000),
                        metadata: { donationId: dId.toString(), issueId: issue1Id.toString() },
                    } as unknown as Stripe.PaymentIntent,
                },
            } as unknown as Stripe.Event);
            await webhookUseCase.execute("{}", sig);
        }

        // Insert excluded non-SUCCEEDED donations + a CONTRIBUTION_REVERSAL to prove fee/wallet isolation
        const pendDonId = new Types.ObjectId();
        const failDonId = new Types.ObjectId();
        createdDonationIds.push(pendDonId, failDonId);
        await DonationModel.insertMany([
            {
                _id: pendDonId,
                issueId: issue1Id,
                userId: donor._id,
                donorName: "Pending",
                amountPaise: 99999,
                currency: "inr",
                status: DonationStatus.PENDING,
                stripePaymentIntentId: `pi_pend_${ts}`,
            },
            {
                _id: failDonId,
                issueId: issue1Id,
                userId: donor._id,
                donorName: "Failed",
                amountPaise: 88888,
                currency: "inr",
                status: DonationStatus.FAILED,
                stripePaymentIntentId: `pi_fail_${ts}`,
            },
        ]);

        // Newer release config must NOT change issue1 saved 20/80 snapshot or 5% fee
        const newerConfig = await FundReleaseConfigurationModel.create({
            operationalSupportPercent: 35,
            finalReleasePercent: 65,
            effectiveFrom: new Date("2099-01-01T00:00:00.000Z"),
            effectiveTo: new Date("2099-12-31T23:59:59.999Z"),
            createdBy: admin._id,
        });
        createdConfigIds.push(newerConfig._id);

        // Stage 1: Operational Support Release (₹2,000 = 200,000 paise)
        const todayStr = formatUtcDateOnly(getTodayUtcMidnight());
        await submitStartDateUseCase.execute(issue1Id.toString(), provider1._id.toString(), todayStr);
        await releaseOpUseCase.execute(issue1Id.toString(), admin._id.toString());

        const afterOpProviderOverview = await providerOverviewUseCase.execute(provider1._id.toString());
        assert.equal(afterOpProviderOverview.wallet.balancePaise, 200000);
        assert.equal(afterOpProviderOverview.credited.operationalSupportPaise, 200000);
        assert.equal(afterOpProviderOverview.credited.completionReleasePaise, 0);
        assert.equal(afterOpProviderOverview.projects.totalSelectedCommunityBudgetPaise, 1000000);
        assert.equal(afterOpProviderOverview.expectedReleases.expectedCompletionReleasePaise, 800000);
        assert.equal(afterOpProviderOverview.expectedReleases.totalRemainingCommunityAllocationPaise, 800000);
        assert.equal(afterOpProviderOverview.reconciliation.isReconciled, true);

        const afterOpAdminOverview = await adminOverviewUseCase.execute({ rangePreset: "ALL_TIME" });
        assert.equal(
            afterOpAdminOverview.platformFees.earnedPlatformFeesPaise -
                baselineAdminOverview.platformFees.earnedPlatformFeesPaise,
            50000
        );
        assert.equal(
            afterOpAdminOverview.providerAllocations.operationalSupportCreditedPaise -
                baselineAdminOverview.providerAllocations.operationalSupportCreditedPaise,
            200000
        );
        assert.equal(
            afterOpAdminOverview.providerAllocations.completionReleasesCreditedPaise -
                baselineAdminOverview.providerAllocations.completionReleasesCreditedPaise,
            0
        );

        // Stage 2: Work start + proof + completion approval (₹8,000 = 800,000 paise)
        const eligibleCompletionNow = new Date(getTodayUtcMidnight().getTime() + 12 * 60 * 60 * 1000);
        await startWorkUseCase.execute({
            issueId: issue1Id.toString(),
            providerUserId: provider1._id.toString(),
            serverNow: eligibleCompletionNow,
        });
        await submitProofUseCase.execute(
            issue1Id.toString(),
            provider1._id.toString(),
            [
                {
                    key: `rev-proof/${ts}.jpg`,
                    url: `https://example.com/${ts}.jpg`,
                    mimeType: "image/jpeg",
                    size: 1024,
                    originalName: "done.jpg",
                },
            ],
            { serverNow: eligibleCompletionNow }
        );
        await reviewCompletionUseCase.execute({
            issueId: issue1Id.toString(),
            adminUserId: admin._id.toString(),
            decision: "APPROVE",
        });

        // Reconcile Provider 1 + Admin totals after completion release
        const afterCompProviderOverview = await providerOverviewUseCase.execute(provider1._id.toString());
        assert.equal(afterCompProviderOverview.wallet.balancePaise, 1000000);
        assert.equal(afterCompProviderOverview.credited.operationalSupportPaise, 200000);
        assert.equal(afterCompProviderOverview.credited.completionReleasePaise, 800000);
        assert.equal(afterCompProviderOverview.credited.totalCreditedPaise, 1000000);
        assert.equal(afterCompProviderOverview.expectedReleases.totalRemainingCommunityAllocationPaise, 0);
        assert.equal(afterCompProviderOverview.projects.completedCommunityEarningsPaise, 1000000);
        assert.equal(afterCompProviderOverview.reconciliation.isReconciled, true);

        const issue1AdminDetail = await adminIssueDetailUseCase.execute(issue1Id.toString());
        assert.equal(issue1AdminDetail.providerBudgetPaise, 1000000);
        assert.equal(issue1AdminDetail.platformFeePaise, 50000);
        assert.equal(issue1AdminDetail.fundingTargetPaise, 1050000);
        assert.equal(issue1AdminDetail.contributions.successfulDonationsTotalPaise, 1050000);
        assert.equal(issue1AdminDetail.contributions.successfulDonationsCount, 2);
        assert.equal(issue1AdminDetail.walletReleases.operationalSupportCreditedPaise, 200000);
        assert.equal(issue1AdminDetail.walletReleases.completionReleaseCreditedPaise, 800000);
        assert.equal(issue1AdminDetail.walletReleases.remainingAllocationPaise, 0);

        // Verify a CONTRIBUTION_REVERSAL never reduces platform fee or provider wallet credits
        const revDonId = new Types.ObjectId();
        createdDonationIds.push(revDonId);
        await JanFixFundsTransactionModel.create({
            type: "CONTRIBUTION_REVERSAL",
            direction: "DEBIT",
            amountPaise: 100000,
            currency: "inr",
            status: "POSTED",
            issueId: issue1Id,
            donationId: revDonId,
            referenceId: `rev_ref_${ts}`,
            description: "Test contribution reversal",
        });

        const afterContribReversalDetail = await adminIssueDetailUseCase.execute(issue1Id.toString());
        assert.equal(afterContribReversalDetail.contributions.recordedContributionReversalsPaise, 100000);
        assert.equal(afterContribReversalDetail.recordedFeeReversalPaise, 0);
        assert.equal(afterContribReversalDetail.platformFeePaise, 50000);
        assert.equal(afterContribReversalDetail.reversalStatus, "NONE");

        // Also inject a non-COMPLETED raw wallet tx document (on a fresh synthetic issueId so unique index passes)
        // to verify aggregation strictly filters status === "COMPLETED" and direction === "CREDIT"
        const syntheticFailedIssueId = new Types.ObjectId();
        createdIssueIds.push(syntheticFailedIssueId);
        await ProviderWalletTransactionModel.collection.insertOne({
            providerUserId: provider1._id,
            issueId: syntheticFailedIssueId,
            proposalId: prop1Id,
            type: "COMPLETION_RELEASE",
            direction: "CREDIT",
            amountPaise: 77777,
            status: "FAILED",
            description: "Synthetic failed wallet tx",
            releasedBy: admin._id,
            createdAt: new Date(),
            updatedAt: new Date(),
        });
        const provider1AfterFailedTx = await providerOverviewUseCase.execute(provider1._id.toString());
        assert.equal(provider1AfterFailedTx.credited.totalCreditedPaise, 1000000);
        assert.equal(provider1AfterFailedTx.wallet.balancePaise, 1000000);
        console.log("  ✓ End-to-end ₹10,000 reconciliation, snapshot immutability & exclusion rules verified");

        // ==================================================================
        // SCENARIO 2: Potential Fee (FUNDRAISING), NGO Exclusion,
        //             Legacy Fallback Date (Asia/Kolkata) Without Mutation
        // ==================================================================
        const issueFundraisingId = new Types.ObjectId();
        const propFundraisingId = new Types.ObjectId();
        const issueNgoId = new Types.ObjectId();
        const propNgoId = new Types.ObjectId();
        const issueLegacyFallbackId = new Types.ObjectId();
        const propLegacyFallbackId = new Types.ObjectId();
        createdIssueIds.push(issueFundraisingId, issueNgoId, issueLegacyFallbackId);
        createdProposalIds.push(propFundraisingId, propNgoId, propLegacyFallbackId);

        const dec1IstSelectedAt = new Date("2026-11-30T20:00:00.000Z"); // 2026-12-01 01:30 IST

        await ProposalModel.insertMany([
            {
                _id: propFundraisingId,
                issueId: issueFundraisingId,
                providerId: provider1._id,
                providerType: ProviderType.NGO,
                status: ProposalStatus.SELECTED,
                fundingType: ProposalFundingType.COMMUNITY_FUNDING,
                issueSnapshot: { title: `${uniqueTag}_Fundraising4k`, description: "Wait" },
                estimatedTeamSize: 2,
                estimatedDurationHours: 4,
                budgetItems: [{ heading: "Paint", amountPaise: 400000 }],
                totalBudgetPaise: 400000,
                executionRoadmap: [{ heading: "Paint", description: "Paint", startTime: "09:00", endTime: "13:00", order: 0 }],
                submittedAt: dec1IstSelectedAt,
            },
            {
                _id: propNgoId,
                issueId: issueNgoId,
                providerId: provider1._id,
                providerType: ProviderType.NGO,
                status: ProposalStatus.SELECTED,
                fundingType: ProposalFundingType.NGO_OWN_FUNDING,
                issueSnapshot: { title: `${uniqueTag}_NgoSelfFunded`, description: "Self" },
                estimatedTeamSize: 3,
                estimatedDurationHours: 5,
                budgetItems: [],
                totalBudgetPaise: 0,
                executionRoadmap: [{ heading: "Work", description: "Work", startTime: "09:00", endTime: "14:00", order: 0 }],
                submittedAt: dec1IstSelectedAt,
            },
            {
                _id: propLegacyFallbackId,
                issueId: issueLegacyFallbackId,
                providerId: provider1._id,
                providerType: ProviderType.NGO,
                status: ProposalStatus.SELECTED,
                fundingType: ProposalFundingType.COMMUNITY_FUNDING,
                issueSnapshot: { title: `${uniqueTag}_LegacyFallback`, description: "Legacy" },
                estimatedTeamSize: 3,
                estimatedDurationHours: 4,
                budgetItems: [{ heading: "Legacy", amountPaise: 200000 }],
                totalBudgetPaise: 200000,
                executionRoadmap: [{ heading: "Legacy", description: "Legacy", startTime: "09:00", endTime: "13:00", order: 0 }],
                submittedAt: dec1IstSelectedAt,
            },
        ]);

        await IssueModel.insertMany([
            {
                _id: issueFundraisingId,
                createdBy: reporter._id,
                title: `${uniqueTag}_Fundraising4k`,
                description: "Potential fee ₹200",
                category: category._id,
                images: [],
                visibility: IssueVisibility.PUBLIC,
                location: { address: "B", city: "Kochi", coordinates: { latitude: 9.93, longitude: 76.26 } },
                status: IssueStatus.FUNDRAISING,
                selectedProposalId: propFundraisingId,
                proposalSelectedAt: dec1IstSelectedAt,
                fundingSnapshot: {
                    fundingType: ProposalFundingType.COMMUNITY_FUNDING,
                    providerBudgetPaise: 400000,
                    platformFeeRatePercent: 5,
                    platformFeePaise: 20000,
                    fundingTargetPaise: 420000,
                    amountRaisedPaise: 0,
                    reservedAmountPaise: 0,
                    operationalSupportPercent: 20,
                    finalReleasePercent: 80,
                    operationalSupportPaise: 80000,
                    finalReleasePaise: 320000,
                    selectedProposalId: propFundraisingId,
                    selectedAt: dec1IstSelectedAt,
                },
            },
            {
                _id: issueNgoId,
                createdBy: reporter._id,
                title: `${uniqueTag}_NgoSelfFunded`,
                description: "NGO own funded project excluded from fees and wallet splits",
                category: category._id,
                images: [],
                visibility: IssueVisibility.PUBLIC,
                location: { address: "C", city: "Kochi", coordinates: { latitude: 9.93, longitude: 76.26 } },
                status: IssueStatus.PLANNED,
                selectedProposalId: propNgoId,
                proposalSelectedAt: dec1IstSelectedAt,
                goalReachedAt: dec1IstSelectedAt,
                fundingSnapshot: {
                    fundingType: ProposalFundingType.NGO_OWN_FUNDING,
                    providerBudgetPaise: 0,
                    platformFeeRatePercent: 5,
                    platformFeePaise: 0,
                    fundingTargetPaise: 0,
                    amountRaisedPaise: 0,
                    reservedAmountPaise: 0,
                    operationalSupportPercent: 20,
                    finalReleasePercent: 80,
                    operationalSupportPaise: 0,
                    finalReleasePaise: 0,
                    selectedProposalId: propNgoId,
                    selectedAt: dec1IstSelectedAt,
                },
            },
            {
                _id: issueLegacyFallbackId,
                createdBy: reporter._id,
                title: `${uniqueTag}_LegacyFallback`,
                description: "Missing goalReachedAt uses selectedAt without mutating DB",
                category: category._id,
                images: [],
                visibility: IssueVisibility.PUBLIC,
                location: { address: "D", city: "Kochi", coordinates: { latitude: 9.93, longitude: 76.26 } },
                status: IssueStatus.PLANNED,
                selectedProposalId: propLegacyFallbackId,
                proposalSelectedAt: dec1IstSelectedAt,
                // Deliberately omit goalReachedAt
                fundingSnapshot: {
                    fundingType: ProposalFundingType.COMMUNITY_FUNDING,
                    providerBudgetPaise: 200000,
                    platformFeeRatePercent: 5,
                    platformFeePaise: 10000,
                    fundingTargetPaise: 210000,
                    amountRaisedPaise: 210000,
                    reservedAmountPaise: 210000,
                    operationalSupportPercent: 20,
                    finalReleasePercent: 80,
                    operationalSupportPaise: 40000,
                    finalReleasePaise: 160000,
                    selectedProposalId: propLegacyFallbackId,
                    selectedAt: dec1IstSelectedAt,
                },
            },
        ]);

        // Query IST single-day custom window 2026-12-01..2026-12-01 -> catches fallback Dec 1 01:30 IST!
        const customDayOverview = await adminOverviewUseCase.execute({
            rangePreset: "CUSTOM",
            startDate: "2026-12-01",
            endDate: "2026-12-01",
        });
        assert.ok(customDayOverview.platformFees.fallbackRecognitionDateCount >= 1);
        assert.ok(customDayOverview.trends.some((t) => t.monthKey === "2026-12" && t.fallbackDatesCount >= 1));

        // Verify legacy issue document remained unmutated in DB
        const legacyUnmutated = await IssueModel.findById(issueLegacyFallbackId).lean();
        assert.equal(legacyUnmutated?.goalReachedAt, undefined);

        // Verify NGO issue is classified NOT_APPLICABLE and absent from earned/potential fees
        const adminIssuesSearch = await adminIssuesUseCase.execute(1, 20, { search: uniqueTag });
        const ngoRow = adminIssuesSearch.items.find((i) => i.issueId === issueNgoId.toString());
        const fundraisingRow = adminIssuesSearch.items.find((i) => i.issueId === issueFundraisingId.toString());
        const legacyRow = adminIssuesSearch.items.find((i) => i.issueId === issueLegacyFallbackId.toString());
        assert.equal(ngoRow?.feeRecognitionStatus, "NOT_APPLICABLE");
        assert.equal(ngoRow?.platformFeePaise, 0);
        assert.equal(fundraisingRow?.feeRecognitionStatus, "POTENTIAL");
        assert.equal(fundraisingRow?.platformFeePaise, 20000);
        assert.equal(legacyRow?.feeRecognitionStatus, "EARNED");
        assert.equal(legacyRow?.usedFallbackDate, true);
        assert.equal(legacyRow?.platformFeePaise, 10000);
        console.log("  ✓ NGO exclusion, potential vs earned, legacy fallback date & IST range queries verified");

        // ==================================================================
        // SCENARIO 3: Provider 2 Wallet Discrepancy + Missing Credit Anomaly
        //             + Strict Cross-Provider Security Isolation
        // ==================================================================
        const issueAnomalyId = new Types.ObjectId();
        const propAnomalyId = new Types.ObjectId();
        createdIssueIds.push(issueAnomalyId);
        createdProposalIds.push(propAnomalyId);

        await ProposalModel.create({
            _id: propAnomalyId,
            issueId: issueAnomalyId,
            providerId: provider2._id,
            providerType: ProviderType.VOLUNTEER_GROUP,
            status: ProposalStatus.SELECTED,
            fundingType: ProposalFundingType.COMMUNITY_FUNDING,
            issueSnapshot: { title: `${uniqueTag}_ResolvedMissingCredit`, description: "Anomaly" },
            estimatedTeamSize: 2,
            estimatedDurationHours: 4,
            budgetItems: [{ heading: "Fix", amountPaise: 500000 }],
            totalBudgetPaise: 500000,
            executionRoadmap: [{ heading: "Fix", description: "Fix", startTime: "09:00", endTime: "13:00", order: 0 }],
            submittedAt: new Date(),
        });

        await IssueModel.create({
            _id: issueAnomalyId,
            createdBy: reporter._id,
            title: `${uniqueTag}_ResolvedMissingCredit`,
            description: "RESOLVED community issue missing completion wallet credit",
            category: category._id,
            images: [],
            visibility: IssueVisibility.PUBLIC,
            location: { address: "E", city: "Kochi", coordinates: { latitude: 9.93, longitude: 76.26 } },
            status: IssueStatus.RESOLVED,
            selectedProposalId: propAnomalyId,
            proposalSelectedAt: new Date(),
            goalReachedAt: new Date(),
            fundingSnapshot: {
                fundingType: ProposalFundingType.COMMUNITY_FUNDING,
                providerBudgetPaise: 500000,
                platformFeeRatePercent: 5,
                platformFeePaise: 25000,
                fundingTargetPaise: 525000,
                amountRaisedPaise: 525000,
                reservedAmountPaise: 525000,
                operationalSupportPercent: 20,
                finalReleasePercent: 80,
                operationalSupportPaise: 100000,
                finalReleasePaise: 400000,
                selectedProposalId: propAnomalyId,
                selectedAt: new Date(),
            },
        });

        // Deliberate mismatch: wallet balance = 250,000 paise while completed tx sum = 100,000 paise
        await ProviderWalletModel.create({
            providerUserId: provider2._id,
            balancePaise: 250000,
            totalCreditedPaise: 250000,
        });
        await ProviderWalletTransactionModel.create({
            providerUserId: provider2._id,
            issueId: issueAnomalyId,
            proposalId: propAnomalyId,
            type: "OPERATIONAL_SUPPORT",
            direction: "CREDIT",
            amountPaise: 100000,
            status: "COMPLETED",
            description: "Operational support only",
            releasedBy: admin._id,
        });

        const p2Overview = await providerOverviewUseCase.execute(provider2._id.toString());
        assert.equal(p2Overview.reconciliation.isReconciled, false);
        assert.equal(p2Overview.reconciliation.discrepancyPaise, 150000);
        assert.equal(p2Overview.expectedReleases.anomalyCount, 1);
        assert.ok(p2Overview.anomalyWarnings.some((w) => w.includes("RESOLVED")));

        // Verify stored ProviderWallet was NEVER auto-mutated by reading dashboard
        const storedWalletP2 = await ProviderWalletModel.findOne({ providerUserId: provider2._id }).lean();
        assert.equal(storedWalletP2?.balancePaise, 250000);

        const adminP2Detail = await adminProviderDetailUseCase.execute(provider2._id.toString());
        assert.equal(adminP2Detail.provider.isWalletReconciled, false);
        assert.equal(adminP2Detail.provider.hasMissingCreditAnomaly, true);
        assert.equal(adminP2Detail.projects[0]?.hasAnomaly, true);

        const adminProvidersList = await adminProvidersUseCase.execute(1, 20, { search: `BetaWorks_${ts}` });
        assert.equal(adminProvidersList.items.length, 1);
        assert.equal(adminProvidersList.items[0]?.isWalletReconciled, false);
        assert.equal(adminProvidersList.items[0]?.hasMissingCreditAnomaly, true);

        // Cross-provider security isolation: Provider 2 cannot read Provider 1's issue financials
        await assert.rejects(
            () => providerProjectDetailUseCase.execute(issue1Id.toString(), provider2._id.toString()),
            (err: { statusCode?: number; message?: string }) =>
                err.statusCode === 403 && /selected service provider/i.test(err.message ?? "")
        );

        const p2Projects = await providerProjectsUseCase.execute(provider2._id.toString(), 1, 20);
        assert.equal(p2Projects.items.some((i) => i.issueId === issue1Id.toString()), false);
        assert.equal(p2Projects.items.some((i) => i.issueId === issueAnomalyId.toString()), true);

        // Controller integration checks (derived strictly from req.user.userId, zero client-supplied providerId)
        const ctrlRes = createMockResponse();
        await providerRevenueController.getOverview(
            { user: { userId: provider1._id.toString(), roles: [Role.SERVICE_PROVIDER] } } as unknown as Request,
            ctrlRes.res,
            ((err?: unknown) => {
                if (err) throw err;
            }) as NextFunction
        );
        assert.equal(ctrlRes.getStatus(), 200);

        const walletCtrlRes = createMockResponse();
        await issueExecutionController.getWallet(
            {
                user: { userId: provider1._id.toString(), roles: [Role.SERVICE_PROVIDER] },
                query: { page: "1", limit: "10", type: "OPERATIONAL_SUPPORT", search: uniqueTag },
            } as unknown as Request,
            walletCtrlRes.res,
            ((err?: unknown) => {
                if (err) throw err;
            }) as NextFunction
        );
        assert.equal(walletCtrlRes.getStatus(), 200);
        const walletData = walletCtrlRes.getBody().data as { transactions: Array<{ type: string }> };
        assert.equal(walletData.transactions.length, 1);
        assert.equal(walletData.transactions[0]?.type, "OPERATIONAL_SUPPORT");

        const adminCtrlRes = createMockResponse();
        await adminRevenueController.getOverview(
            { query: { rangePreset: "ALL_TIME" } } as unknown as Request,
            adminCtrlRes.res,
            ((err?: unknown) => {
                if (err) throw err;
            }) as NextFunction
        );
        assert.equal(adminCtrlRes.getStatus(), 200);
        console.log("  ✓ Discrepancy detection, RESOLVED anomaly, cross-provider isolation & controller endpoints verified");

        console.log("\nALL FINANCIAL REVENUE & RECONCILIATION TESTS PASSED!");
    } finally {
        await cleanupTestJanFixFundsLedger({
            issueIds: createdIssueIds,
            donationIds: createdDonationIds,
        });
        await Promise.all([
            ProviderWalletTransactionModel.deleteMany({ issueId: { $in: createdIssueIds } }),
            ProviderWalletModel.deleteMany({ providerUserId: { $in: createdUserIds } }),
            NotificationOutboxModel.deleteMany({ issueId: { $in: createdIssueIds } }),
            NotificationModel.deleteMany({ issueId: { $in: createdIssueIds } }),
            DonationModel.deleteMany({ _id: { $in: createdDonationIds } }),
            ProposalModel.deleteMany({ _id: { $in: createdProposalIds } }),
            IssueModel.deleteMany({ _id: { $in: createdIssueIds } }),
            UserModel.deleteMany({ _id: { $in: createdUserIds } }),
            CategoryModel.deleteMany({ _id: { $in: createdCategoryIds } }),
            ...(createdConfigIds.length > 0
                ? [FundReleaseConfigurationModel.deleteMany({ _id: { $in: createdConfigIds } })]
                : []),
        ]);
        await mongoose.disconnect();
    }
}

runTests().catch((err) => {
    console.error("FINANCIAL REVENUE & RECONCILIATION TEST FAILED:", err);
    process.exit(1);
});
