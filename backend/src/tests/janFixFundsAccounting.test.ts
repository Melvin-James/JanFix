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
import { GetIssueDonationsUseCase } from "../application/use-cases/donation/GetIssueDonationsUseCase.ts";
import { SubmitExpectedStartDateUseCase } from "../application/use-cases/issue/SubmitExpectedStartDateUseCase.ts";
import { ReleaseOperationalSupportUseCase } from "../application/use-cases/issue/ReleaseOperationalSupportUseCase.ts";
import { SubmitCompletionProofUseCase } from "../application/use-cases/issue/SubmitCompletionProofUseCase.ts";
import { StartWorkExecutionUseCase } from "../application/use-cases/issue/StartWorkExecutionUseCase.ts";
import { ReviewIssueCompletionUseCase } from "../application/use-cases/issue/ReviewIssueCompletionUseCase.ts";
import { AdminFundsController } from "../presentation/controllers/admin/AdminFundsController.ts";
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
        getBody: () => body as { success: boolean; data: Record<string, unknown> },
    };
}

async function runTests() {
    console.log("=== JanFix Funds Accounting Boundaries & Regression Tests ===");

    const mongoUri = resolveSafeTestMongoUri();
    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });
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
    const adminFundsController = new AdminFundsController();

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
    const submitProofUseCase = new SubmitCompletionProofUseCase(
        issueRepo,
        proposalRepo,
        notificationRepo,
        userRepo
    );
    const startWorkUseCase = new StartWorkExecutionUseCase(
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
    const getIssueDonationsUseCase = new GetIssueDonationsUseCase(donationRepo);

    const createdCategoryIds: Types.ObjectId[] = [];
    const createdUserIds: Types.ObjectId[] = [];
    const createdIssueIds: Types.ObjectId[] = [];
    const createdProposalIds: Types.ObjectId[] = [];
    const createdDonationIds: Types.ObjectId[] = [];
    const createdConfigIds: Types.ObjectId[] = [];

    const ts = Date.now();

    try {
        // Capture authoritative baseline before test records
        const baseline = await fundsRepo.getAdminFundsSummary(walletRepo);

        // Seed category, users, and issues
        const category = await CategoryModel.create({
            name: `FundsAccounting_${ts}`,
            description: "Accounting boundary test category",
            isActive: true,
        });
        createdCategoryIds.push(category._id);

        const reporter = await UserModel.create({
            fullName: "Accounting Reporter",
            email: `acc_rep_${ts}@test.com`,
            password: "Password123!",
            roles: [Role.USER],
            activeMode: "USER",
            isVerified: true,
            authProvider: AuthProvider.LOCAL,
            accountStatus: AccountStatus.ACTIVE,
        });
        const donor1 = await UserModel.create({
            fullName: "Donor One",
            email: `acc_d1_${ts}@test.com`,
            password: "Password123!",
            roles: [Role.USER],
            activeMode: "USER",
            isVerified: true,
            authProvider: AuthProvider.LOCAL,
            accountStatus: AccountStatus.ACTIVE,
        });
        const donor2 = await UserModel.create({
            fullName: "Donor Two",
            email: `acc_d2_${ts}@test.com`,
            password: "Password123!",
            roles: [Role.USER],
            activeMode: "USER",
            isVerified: true,
            authProvider: AuthProvider.LOCAL,
            accountStatus: AccountStatus.ACTIVE,
        });
        const admin = await UserModel.create({
            fullName: "Accounting Admin",
            email: `acc_adm_${ts}@test.com`,
            password: "Password123!",
            roles: [Role.ADMIN],
            activeMode: "USER",
            isVerified: true,
            authProvider: AuthProvider.LOCAL,
            accountStatus: AccountStatus.ACTIVE,
        });
        const provider = await UserModel.create({
            fullName: "Provider One",
            email: `acc_prov_${ts}@test.com`,
            password: "Password123!",
            roles: [Role.USER, Role.SERVICE_PROVIDER],
            activeMode: "SERVICE_PROVIDER",
            isVerified: true,
            authProvider: AuthProvider.LOCAL,
            accountStatus: AccountStatus.ACTIVE,
            providerProfile: {
                identity: {
                    providerName: "CleanCity Engineers",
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
        createdUserIds.push(reporter._id, donor1._id, donor2._id, admin._id, provider._id);

        // Issue 1: Exact ₹15,225 (1,522,500 paise) scenario -> 1,450,000 budget + 72,500 fee, 20/80 split -> 290,000 op support
        const issue1Id = new Types.ObjectId();
        const prop1Id = new Types.ObjectId();
        createdIssueIds.push(issue1Id);
        createdProposalIds.push(prop1Id);

        await ProposalModel.create({
            _id: prop1Id,
            issueId: issue1Id,
            providerId: provider._id,
            providerType: ProviderType.NGO,
            status: ProposalStatus.SELECTED,
            fundingType: ProposalFundingType.COMMUNITY_FUNDING,
            issueSnapshot: { title: `Waste Pile Repro ${ts}`, description: "Cleanup" },
            estimatedTeamSize: 4,
            estimatedDurationHours: 8,
            budgetItems: [{ heading: "Equipment", amountPaise: 1450000 }],
            totalBudgetPaise: 1450000,
            executionRoadmap: [{ heading: "Clean", description: "Clear waste", startTime: "09:00", endTime: "17:00", order: 0 }],
            submittedAt: new Date(),
        });

        await IssueModel.create({
            _id: issue1Id,
            createdBy: reporter._id,
            title: `Waste Pile Repro ${ts}`,
            description: "Reproduce ₹15,225 contributions + ₹2,900 operational release",
            category: category._id,
            images: [],
            visibility: IssueVisibility.PUBLIC,
            location: { address: "Ward 1", city: "Kochi", coordinates: { latitude: 9.93, longitude: 76.26 } },
            status: IssueStatus.FUNDRAISING,
            selectedProposalId: prop1Id,
            proposalSelectedAt: new Date(),
            fundingSnapshot: {
                fundingType: ProposalFundingType.COMMUNITY_FUNDING,
                providerBudgetPaise: 1450000,
                platformFeeRatePercent: 5,
                platformFeePaise: 72500,
                fundingTargetPaise: 1522500,
                amountRaisedPaise: 0,
                reservedAmountPaise: 1522500,
                operationalSupportPercent: 20,
                finalReleasePercent: 80,
                operationalSupportPaise: 290000,
                finalReleasePaise: 1160000,
                selectedProposalId: prop1Id,
                selectedAt: new Date(),
            },
        });

        // Issue 2: Active FUNDRAISING issue for non-SUCCEEDED donations and potential vs collected fee isolation
        const issue2Id = new Types.ObjectId();
        const prop2Id = new Types.ObjectId();
        createdIssueIds.push(issue2Id);
        createdProposalIds.push(prop2Id);

        await ProposalModel.create({
            _id: prop2Id,
            issueId: issue2Id,
            providerId: provider._id,
            providerType: ProviderType.NGO,
            status: ProposalStatus.SELECTED,
            fundingType: ProposalFundingType.COMMUNITY_FUNDING,
            issueSnapshot: { title: `Active Fundraising ${ts}`, description: "Drainage" },
            estimatedTeamSize: 2,
            estimatedDurationHours: 4,
            budgetItems: [{ heading: "Pipes", amountPaise: 100000 }],
            totalBudgetPaise: 100000,
            executionRoadmap: [{ heading: "Fix", description: "Fix pipes", startTime: "09:00", endTime: "13:00", order: 0 }],
            submittedAt: new Date(),
        });

        await IssueModel.create({
            _id: issue2Id,
            createdBy: reporter._id,
            title: `Active Fundraising ${ts}`,
            description: "Pending/Failed/Canceled isolation and potential fee test",
            category: category._id,
            images: [],
            visibility: IssueVisibility.PUBLIC,
            location: { address: "Ward 2", city: "Kochi", coordinates: { latitude: 9.94, longitude: 76.27 } },
            status: IssueStatus.FUNDRAISING,
            selectedProposalId: prop2Id,
            proposalSelectedAt: new Date(),
            fundingSnapshot: {
                fundingType: ProposalFundingType.COMMUNITY_FUNDING,
                providerBudgetPaise: 100000,
                platformFeeRatePercent: 5,
                platformFeePaise: 5000,
                fundingTargetPaise: 105000,
                amountRaisedPaise: 0,
                reservedAmountPaise: 30000,
                operationalSupportPercent: 20,
                finalReleasePercent: 80,
                operationalSupportPaise: 20000,
                finalReleasePaise: 80000,
                selectedProposalId: prop2Id,
                selectedAt: new Date(),
            },
        });

        // ------------------------------------------------------------------
        // Test 1 & 9: Successful community donations increase Gross Contributions Received
        // ------------------------------------------------------------------
        const donationAmounts = [250000, 250000, 800000, 222500]; // sums to 1,522,500 paise (₹15,225)
        const donationDocs: Array<{ _id: Types.ObjectId; pi: string; amountPaise: number }> = [];

        const createAndSucceedDonation = async (index: number, amountPaise: number) => {
            const dId = new Types.ObjectId();
            const pi = `pi_acc_${ts}_${index}`;
            createdDonationIds.push(dId);
            donationDocs.push({ _id: dId, pi, amountPaise });

            await DonationModel.create({
                _id: dId,
                issueId: issue1Id,
                userId: index % 2 === 0 ? donor1._id : donor2._id,
                donorName: index % 2 === 0 ? "Donor One" : "Donor Two",
                donorEmail: index % 2 === 0 ? donor1.email : donor2.email,
                isAnonymous: index === 0,
                amountPaise,
                currency: "inr",
                status: DonationStatus.PENDING,
                stripePaymentIntentId: pi,
            });

            const sig = `sig_d_${index}`;
            stripeService.registerMockEvent(sig, {
                id: `evt_d_${ts}_${index}`,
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
        };

        // First donation increases Gross Contributions Received by 250,000 paise
        await createAndSucceedDonation(0, donationAmounts[0]!);

        const afterFirstDonation = await fundsRepo.getAdminFundsSummary(walletRepo);
        assert.equal(
            afterFirstDonation.totalAmountContributedPaise - baseline.totalAmountContributedPaise,
            250000,
            "Single successful donation must increase Gross Contributions Received by exact integer paise"
        );
        assert.equal(
            afterFirstDonation.totalContributionCreditsPaise,
            afterFirstDonation.totalAmountContributedPaise,
            "totalContributionCreditsPaise must equal authoritative Donation aggregation"
        );
        assert.equal(
            afterFirstDonation.platformFeeCollectedPaise - baseline.platformFeeCollectedPaise,
            0,
            "Platform Fee Collected must not be recognized while issue is still FUNDRAISING"
        );

        // Remaining 3 donations complete the 1,522,500 goal -> GOAL_REACHED
        for (let i = 1; i < donationAmounts.length; i++) {
            await createAndSucceedDonation(i, donationAmounts[i]!);
        }

        const afterAllDonations = await fundsRepo.getAdminFundsSummary(walletRepo);
        assert.equal(
            afterAllDonations.totalAmountContributedPaise - baseline.totalAmountContributedPaise,
            1522500,
            "Multiple successful donations for the same issue must sum to 1,522,500 paise"
        );
        assert.equal(
            afterAllDonations.totalSuccessfulContributions - baseline.totalSuccessfulContributions,
            4
        );
        assert.equal(
            afterAllDonations.platformFeeCollectedPaise - baseline.platformFeeCollectedPaise,
            72500,
            "Platform Fee Collected must increase by saved 72,500 paise snapshot once GOAL_REACHED"
        );
        assert.equal(
            afterAllDonations.potentialPlatformFeePaise - baseline.potentialPlatformFeePaise,
            5000,
            "Active FUNDRAISING issue2 fee (5,000 paise) must appear only in potentialPlatformFeePaise"
        );
        console.log("  ✓ Successful donations, multiple-donation summation & fee recognition verified");

        // ------------------------------------------------------------------
        // Test 8: Repeated webhook processing does not duplicate contribution
        // ------------------------------------------------------------------
        await webhookUseCase.execute("{}", "sig_d_0");
        await webhookUseCase.execute("{}", "sig_d_3");

        const afterDuplicateWebhooks = await fundsRepo.getAdminFundsSummary(walletRepo);
        assert.equal(
            afterDuplicateWebhooks.totalAmountContributedPaise,
            afterAllDonations.totalAmountContributedPaise,
            "Repeated webhook delivery must not duplicate Gross Contributions Received"
        );
        assert.equal(
            afterDuplicateWebhooks.totalSuccessfulContributions,
            afterAllDonations.totalSuccessfulContributions
        );
        const issue1AfterDup = await IssueModel.findById(issue1Id).lean();
        assert.equal(issue1AfterDup?.fundingSnapshot?.amountRaisedPaise, 1522500);
        console.log("  ✓ Repeated webhook idempotency verified");

        // ------------------------------------------------------------------
        // Test 2 & 3: PENDING, PROCESSING, FAILED, CANCELED donations excluded
        // ------------------------------------------------------------------
        const pendingId = new Types.ObjectId();
        const processingId = new Types.ObjectId();
        const failedId = new Types.ObjectId();
        const canceledId = new Types.ObjectId();
        createdDonationIds.push(pendingId, processingId, failedId, canceledId);

        const piFailed = `pi_fail_${ts}`;
        const piCanceled = `pi_canc_${ts}`;

        await DonationModel.insertMany([
            {
                _id: pendingId,
                issueId: issue2Id,
                userId: donor1._id,
                donorName: "Donor One",
                amountPaise: 10000,
                currency: "inr",
                status: DonationStatus.PENDING,
                stripePaymentIntentId: `pi_pend_${ts}`,
            },
            {
                _id: processingId,
                issueId: issue2Id,
                userId: donor2._id,
                donorName: "Donor Two",
                amountPaise: 20000,
                currency: "inr",
                status: DonationStatus.PROCESSING,
                stripePaymentIntentId: `pi_proc_${ts}`,
            },
            {
                _id: failedId,
                issueId: issue2Id,
                userId: reporter._id,
                donorName: "Accounting Reporter",
                amountPaise: 15000,
                currency: "inr",
                status: DonationStatus.PENDING,
                stripePaymentIntentId: piFailed,
            },
            {
                _id: canceledId,
                issueId: issue2Id,
                userId: admin._id,
                donorName: "Accounting Admin",
                amountPaise: 25000,
                currency: "inr",
                status: DonationStatus.PENDING,
                stripePaymentIntentId: piCanceled,
            },
        ]);

        // Transition failed and canceled via webhooks
        stripeService.registerMockEvent("sig_fail", {
            id: `evt_fail_${ts}`,
            type: "payment_intent.payment_failed",
            data: {
                object: {
                    id: piFailed,
                    amount: 15000,
                    currency: "inr",
                    last_payment_error: { message: "Card declined" },
                    metadata: { donationId: failedId.toString(), issueId: issue2Id.toString() },
                } as unknown as Stripe.PaymentIntent,
            },
        } as unknown as Stripe.Event);
        await webhookUseCase.execute("{}", "sig_fail");

        stripeService.registerMockEvent("sig_cancel", {
            id: `evt_canc_${ts}`,
            type: "payment_intent.canceled",
            data: {
                object: {
                    id: piCanceled,
                    amount: 25000,
                    currency: "inr",
                    metadata: { donationId: canceledId.toString(), issueId: issue2Id.toString() },
                } as unknown as Stripe.PaymentIntent,
            },
        } as unknown as Stripe.Event);
        await webhookUseCase.execute("{}", "sig_cancel");

        const failedDoc = await DonationModel.findById(failedId).lean();
        const canceledDoc = await DonationModel.findById(canceledId).lean();
        assert.equal(failedDoc?.status, DonationStatus.FAILED);
        assert.equal(canceledDoc?.status, DonationStatus.CANCELED);

        const afterNonSucceeded = await fundsRepo.getAdminFundsSummary(walletRepo);
        assert.equal(
            afterNonSucceeded.totalAmountContributedPaise,
            afterAllDonations.totalAmountContributedPaise,
            "PENDING, PROCESSING, FAILED, and CANCELED donations must never increase Gross Contributions Received"
        );
        assert.equal(
            afterNonSucceeded.totalSuccessfulContributions,
            afterAllDonations.totalSuccessfulContributions
        );
        console.log("  ✓ Non-SUCCEEDED donation exclusions (PENDING/PROCESSING/FAILED/CANCELED) verified");

        // ------------------------------------------------------------------
        // Test 11: Saved funding snapshot fee rule unaffected by newer release config
        // ------------------------------------------------------------------
        const newerConfig = await FundReleaseConfigurationModel.create({
            operationalSupportPercent: 30,
            finalReleasePercent: 70,
            effectiveFrom: new Date("2099-01-01T00:00:00.000Z"),
            effectiveTo: new Date("2099-12-31T23:59:59.999Z"),
            createdBy: admin._id,
        });
        createdConfigIds.push(newerConfig._id);

        const afterNewConfig = await fundsRepo.getAdminFundsSummary(walletRepo);
        assert.equal(
            afterNewConfig.platformFeeCollectedPaise,
            afterAllDonations.platformFeeCollectedPaise,
            "Platform fee aggregation must use saved issue snapshot, not newer configuration"
        );

        // ------------------------------------------------------------------
        // Test 4, 6, 7 & Reproduction: ₹2,900 OPERATIONAL_SUPPORT release
        // ------------------------------------------------------------------
        const todayStr = formatUtcDateOnly(getTodayUtcMidnight());
        await submitStartDateUseCase.execute(issue1Id.toString(), provider._id.toString(), todayStr);

        const opReleaseResult = await releaseOpUseCase.execute(issue1Id.toString(), admin._id.toString());
        assert.equal(opReleaseResult.transaction.amountPaise, 290000);
        assert.equal(opReleaseResult.transaction.type, "OPERATIONAL_SUPPORT");

        const afterOpRelease = await fundsRepo.getAdminFundsSummary(walletRepo);
        assert.equal(
            afterOpRelease.totalAmountContributedPaise,
            afterAllDonations.totalAmountContributedPaise,
            "₹2,900 operational support release must leave Gross Contributions Received unchanged"
        );
        assert.equal(
            afterOpRelease.totalContributionCreditsPaise,
            afterAllDonations.totalContributionCreditsPaise,
            "totalContributionCreditsPaise must remain unchanged after operational support release"
        );
        assert.equal(
            afterOpRelease.platformFeeCollectedPaise,
            afterAllDonations.platformFeeCollectedPaise,
            "Operational support release must not change Platform Fee Collected"
        );
        assert.equal(
            afterOpRelease.operationalSupportCreditedPaise - afterAllDonations.operationalSupportCreditedPaise,
            290000,
            "Provider Releases Credited must report +290,000 paise (₹2,900) operational support separately"
        );
        assert.equal(
            afterOpRelease.completionReleaseCreditedPaise,
            afterAllDonations.completionReleaseCreditedPaise
        );

        const issue1AfterOp = await IssueModel.findById(issue1Id).lean();
        assert.equal(
            issue1AfterOp?.fundingSnapshot?.amountRaisedPaise,
            1522500,
            "Operational support release must not increment issue amountRaisedPaise"
        );
        assert.equal(issue1AfterOp?.status, IssueStatus.PLANNED);
        assert.equal(
            await DonationModel.countDocuments({ issueId: issue1Id }),
            4,
            "Operational support release must not create Donation records"
        );
        console.log("  ✓ ₹2,900 operational support release isolation & reproduction verified");

        // ------------------------------------------------------------------
        // Test 5, 6, 7: COMPLETION_RELEASE credit isolation
        // ------------------------------------------------------------------
        const todayMidnightMs = getTodayUtcMidnight().getTime();
        const eligibleCompletionNow = new Date(todayMidnightMs + 12 * 60 * 60 * 1000); // 17:30 IST (> 17:00 IST endTime)
        await startWorkUseCase.execute({
            issueId: issue1Id.toString(),
            providerUserId: provider._id.toString(),
            serverNow: eligibleCompletionNow,
        });
        await submitProofUseCase.execute(
            issue1Id.toString(),
            provider._id.toString(),
            [
                {
                    key: `proofs/${ts}.jpg`,
                    url: `https://example.com/${ts}.jpg`,
                    mimeType: "image/jpeg",
                    size: 2048,
                    originalName: "proof.jpg",
                },
            ],
            { serverNow: eligibleCompletionNow }
        );
        await reviewCompletionUseCase.execute({
            issueId: issue1Id.toString(),
            adminUserId: admin._id.toString(),
            decision: "APPROVE",
        });

        const afterCompletionRelease = await fundsRepo.getAdminFundsSummary(walletRepo);
        assert.equal(
            afterCompletionRelease.totalAmountContributedPaise,
            afterAllDonations.totalAmountContributedPaise,
            "COMPLETION_RELEASE must not increase Gross Contributions Received"
        );
        assert.equal(
            afterCompletionRelease.totalContributionCreditsPaise,
            afterAllDonations.totalContributionCreditsPaise
        );
        assert.equal(
            afterCompletionRelease.platformFeeCollectedPaise,
            afterAllDonations.platformFeeCollectedPaise,
            "COMPLETION_RELEASE must not increase Platform Fee Collected"
        );
        assert.equal(
            afterCompletionRelease.completionReleaseCreditedPaise - afterOpRelease.completionReleaseCreditedPaise,
            1160000,
            "Completion release must be tracked independently in completionReleaseCreditedPaise"
        );

        const issue1AfterComp = await IssueModel.findById(issue1Id).lean();
        assert.equal(issue1AfterComp?.fundingSnapshot?.amountRaisedPaise, 1522500);
        assert.equal(issue1AfterComp?.status, IssueStatus.RESOLVED);
        assert.equal(await DonationModel.countDocuments({ issueId: issue1Id }), 4);

        const walletAfterComp = await ProviderWalletModel.findOne({ providerUserId: provider._id }).lean();
        assert.equal(walletAfterComp?.balancePaise, 1450000);
        console.log("  ✓ COMPLETION_RELEASE isolation verified");

        // ------------------------------------------------------------------
        // Test 10: Issue-level contribution history & HTTP controller summary
        // ------------------------------------------------------------------
        const issueDonations = await getIssueDonationsUseCase.execute(issue1Id.toString(), 1, 10);
        assert.equal(issueDonations.totalDonors, 4);
        assert.equal(issueDonations.totalAmountRaisedPaise, 1522500);

        const txMockRes = createMockResponse();
        await adminFundsController.getIssueTransactions(
            { params: { issueId: issue1Id.toString() }, query: { page: "1", pageSize: "15" } } as unknown as Request,
            txMockRes.res,
            ((err?: unknown) => {
                if (err) throw err;
            }) as NextFunction
        );
        assert.equal(txMockRes.getStatus(), 200);
        const txData = txMockRes.getBody().data as {
            transactions: Array<{ amountPaise: number }>;
            totalItems: number;
        };
        assert.equal(txData.totalItems, 4);
        assert.equal(
            txData.transactions.reduce((acc, t) => acc + t.amountPaise, 0),
            1522500
        );

        const summaryMockRes = createMockResponse();
        await adminFundsController.getSummary(
            {} as Request,
            summaryMockRes.res,
            ((err?: unknown) => {
                if (err) throw err;
            }) as NextFunction
        );
        assert.equal(summaryMockRes.getStatus(), 200);
        const httpSummary = summaryMockRes.getBody().data;
        assert.equal(httpSummary.totalAmountContributedPaise, afterCompletionRelease.totalAmountContributedPaise);
        assert.equal(httpSummary.totalContributionCreditsPaise, afterCompletionRelease.totalAmountContributedPaise);
        assert.equal(httpSummary.platformFeeCollectedPaise, afterCompletionRelease.platformFeeCollectedPaise);
        assert.equal(httpSummary.operationalSupportCreditedPaise, afterCompletionRelease.operationalSupportCreditedPaise);
        assert.equal(httpSummary.completionReleaseCreditedPaise, afterCompletionRelease.completionReleaseCreditedPaise);
        console.log("  ✓ Issue-level contribution histories & controller endpoint verified");

        // ------------------------------------------------------------------
        // Requirement 1: No silent fallback to JanFixFundsAccountModel on error
        // ------------------------------------------------------------------
        const originalAggregate = DonationModel.aggregate;
        try {
            (DonationModel as unknown as { aggregate: () => Promise<never> }).aggregate = async () => {
                throw new Error("Simulated Donation aggregation failure");
            };
            await assert.rejects(
                () => fundsRepo.getAdminFundsSummary(walletRepo),
                /Simulated Donation aggregation failure/
            );
        } finally {
            (DonationModel as unknown as { aggregate: typeof originalAggregate }).aggregate = originalAggregate;
        }
        console.log("  ✓ Confirmed no silent fallback to mutable cache when Donation aggregation fails");

        console.log("\nALL JANFIX FUNDS ACCOUNTING REGRESSION TESTS PASSED!");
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
    console.error("JANFIX FUNDS ACCOUNTING TEST FAILED:", err);
    process.exit(1);
});
