import assert from "node:assert/strict";
import path from "node:path";
import mongoose, { Types } from "mongoose";
import dotenv from "dotenv";
import type Stripe from "stripe";

dotenv.config({ path: path.resolve(process.cwd(), "backend/.env") });
dotenv.config();

import { IssueStatus } from "../domain/enums/IssueStatus.ts";
import { IssueVisibility } from "../domain/enums/IssueVisibility.ts";
import { ProposalFundingType } from "../domain/enums/ProposalFundingType.ts";
import { ProposalStatus } from "../domain/enums/ProposalStatus.ts";
import { ProviderType } from "../domain/enums/ProviderType.ts";
import { DonationStatus } from "../domain/enums/DonationStatus.ts";
import { NotificationType } from "../domain/enums/NotificationType.ts";
import { Role } from "../domain/enums/Role.ts";
import { AuthProvider } from "../domain/enums/AuthProvider.ts";
import { AccountStatus } from "../domain/enums/AccountStatus.ts";
import { ApplicationStatus } from "../domain/enums/ApplicationStatus.ts";
import { ProviderStatus } from "../domain/enums/ProviderStatus.ts";

import { IssueModel } from "../infrastructure/models/IssueModel.ts";
import { UserModel } from "../infrastructure/models/UserModel.ts";
import { CategoryModel } from "../infrastructure/models/CategoryModel.ts";
import { ProposalModel } from "../infrastructure/models/ProposalModel.ts";
import { DonationModel } from "../infrastructure/models/DonationModel.ts";
import { NotificationModel } from "../infrastructure/models/NotificationModel.ts";
import { NotificationOutboxModel } from "../infrastructure/models/NotificationOutboxModel.ts";
import { JanFixFundsTransactionModel } from "../infrastructure/models/JanFixFundsTransactionModel.ts";
import { ProviderWalletModel } from "../infrastructure/models/ProviderWalletModel.ts";

import { IssueRepository } from "../infrastructure/repositories/IssueRepository.ts";
import { ProposalRepository } from "../infrastructure/repositories/ProposalRepository.ts";
import { DonationRepository } from "../infrastructure/repositories/DonationRepository.ts";
import { NotificationRepository } from "../infrastructure/repositories/NotificationRepository.ts";
import { UserRepository } from "../infrastructure/repositories/UserRepository.ts";
import { JanFixFundsRepository } from "../infrastructure/repositories/JanFixFundsRepository.ts";
import { cleanupTestJanFixFundsLedger, resolveSafeTestMongoUri } from "./helpers/janFixFundsTestHelper.ts";
import { StripeService, type CreatePaymentIntentParams } from "../infrastructure/services/StripeService.ts";
import { NotificationOutboxService } from "../application/services/NotificationOutboxService.ts";
import type { IStorageService } from "../application/services/IStorageService.ts";
import type { INotificationRepository } from "../domain/interface/INotificationRepository.ts";

import { HandleStripeWebhookUseCase } from "../application/use-cases/donation/HandleStripeWebhookUseCase.ts";
import { GetProviderGoalReachedUseCase } from "../application/use-cases/provider/GetProviderGoalReachedUseCase.ts";
import { SubmitExpectedStartDateUseCase } from "../application/use-cases/issue/SubmitExpectedStartDateUseCase.ts";
import { GetAdminFundReleasesUseCase } from "../application/use-cases/admin/GetAdminFundReleasesUseCase.ts";
import { authorizeRoles } from "../presentation/middlewares/roleMiddleware.ts";
import { submitExpectedStartDateSchema } from "../presentation/validators/provider/expectedStartDateValidator.ts";
import { formatUtcDateOnly, getTodayUtcMidnight } from "../shared/utils/dateOnly.ts";

class MockStorageService implements IStorageService {
    async upload() {
        return {
            key: "mock-key",
            originalName: "img.jpg",
            mimeType: "image/jpeg",
            size: 1000,
            url: "https://example.com/img.jpg",
        };
    }
    async getPresignedUrl(key: string) {
        return `https://cdn.example.com/${key}`;
    }
    async delete() {}
}

class MockStripeService extends StripeService {
    private _eventMap = new Map<string, Stripe.Event>();

    override async createPaymentIntent(params: CreatePaymentIntentParams): Promise<Stripe.PaymentIntent> {
        return { id: `pi_${Date.now()}`, amount: params.amountPaise } as unknown as Stripe.PaymentIntent;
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

async function runTests() {
    console.log("=== JanFix Goal Reached, Expected Start Date & Admin Fund Releases Tests ===");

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
    ]);

    const issueRepo = new IssueRepository();
    const proposalRepo = new ProposalRepository();
    const donationRepo = new DonationRepository();
    const notificationRepo = new NotificationRepository();
    const userRepo = new UserRepository();
    const fundsRepo = new JanFixFundsRepository();
    const storageService = new MockStorageService();
    const stripeService = new MockStripeService();

    const createdCategoryIds: Types.ObjectId[] = [];
    const createdUserIds: Types.ObjectId[] = [];
    const createdIssueIds: Types.ObjectId[] = [];
    const createdProposalIds: Types.ObjectId[] = [];
    const createdDonationIds: Types.ObjectId[] = [];

    const addDaysUtcStr = (days: number): string => {
        const d = getTodayUtcMidnight();
        d.setUTCDate(d.getUTCDate() + days);
        return formatUtcDateOnly(d);
    };

    try {
        const categoryId = new Types.ObjectId();
        createdCategoryIds.push(categoryId);
        await CategoryModel.create({
            _id: categoryId,
            name: `GoalReachedCat_${Date.now()}`,
            description: "Test category",
            isActive: true,
        });

        const reporterId = new Types.ObjectId();
        const donor2Id = new Types.ObjectId();
        const provider1Id = new Types.ObjectId();
        const provider2Id = new Types.ObjectId();
        const admin1Id = new Types.ObjectId();
        const admin2Id = new Types.ObjectId();
        const blockedAdminId = new Types.ObjectId();
        createdUserIds.push(reporterId, donor2Id, provider1Id, provider2Id, admin1Id, admin2Id, blockedAdminId);

        await UserModel.insertMany([
            {
                _id: reporterId,
                fullName: "Citizen Reporter",
                email: `reporter_${Date.now()}@test.com`,
                roles: [Role.USER],
                isVerified: true,
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
            },
            {
                _id: donor2Id,
                fullName: "Second Donor",
                email: `donor2_${Date.now()}@test.com`,
                roles: [Role.USER],
                isVerified: true,
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
            },
            {
                _id: provider1Id,
                fullName: "Ravi Kumar",
                email: `provider1_${Date.now()}@test.com`,
                roles: [Role.USER, Role.SERVICE_PROVIDER],
                activeMode: "SERVICE_PROVIDER",
                isVerified: true,
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
                providerProfile: {
                    identity: {
                        providerType: ProviderType.NGO,
                        providerName: "CleanWater Civic Org",
                    },
                    documents: {
                        logo: {
                            key: "logos/cw.png",
                            url: "https://old.example.com/cw.png",
                            originalName: "cw.png",
                            mimeType: "image/png",
                            size: 100,
                        },
                    },
                    workPreferences: {},
                    status: {
                        applicationStatus: ApplicationStatus.APPROVED,
                        providerStatus: ProviderStatus.ACTIVE,
                        submittedAt: new Date(),
                    },
                },
            },
            {
                _id: provider2Id,
                fullName: "Other Provider",
                email: `provider2_${Date.now()}@test.com`,
                roles: [Role.USER, Role.SERVICE_PROVIDER],
                activeMode: "SERVICE_PROVIDER",
                isVerified: true,
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
                providerProfile: {
                    identity: {
                        providerType: ProviderType.INDIVIDUAL,
                        providerName: "Other Civic Works",
                    },
                    documents: {},
                    workPreferences: {},
                    status: {
                        applicationStatus: ApplicationStatus.APPROVED,
                        providerStatus: ProviderStatus.ACTIVE,
                        submittedAt: new Date(),
                    },
                },
            },
            {
                _id: admin1Id,
                fullName: "Admin One",
                email: `admin1_${Date.now()}@test.com`,
                roles: [Role.ADMIN],
                isVerified: true,
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
            },
            {
                _id: admin2Id,
                fullName: "Admin Two",
                email: `admin2_${Date.now()}@test.com`,
                roles: [Role.USER, Role.ADMIN],
                isVerified: true,
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
            },
            {
                _id: blockedAdminId,
                fullName: "Blocked Admin",
                email: `blocked_admin_${Date.now()}@test.com`,
                roles: [Role.ADMIN],
                isVerified: true,
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.BLOCKED,
            },
        ]);

        // ------------------------------------------------------------------
        // 1. Goal Reached Notification + Outbox Fallback + Idempotency
        // ------------------------------------------------------------------
        const issue1Id = new Types.ObjectId();
        const selectedProp1Id = new Types.ObjectId();
        const unselectedProp1Id = new Types.ObjectId();
        createdIssueIds.push(issue1Id);
        createdProposalIds.push(selectedProp1Id, unselectedProp1Id);

        await ProposalModel.insertMany([
            {
                _id: selectedProp1Id,
                issueId: issue1Id,
                providerId: provider1Id,
                providerType: ProviderType.NGO,
                status: ProposalStatus.SELECTED,
                fundingType: ProposalFundingType.COMMUNITY_FUNDING,
                issueSnapshot: { title: "Fix Ward 9 Drain", description: "Broken drain cover" },
                estimatedTeamSize: 5,
                estimatedDurationHours: 12,
                budgetItems: [{ heading: "Concrete & Grates", amountPaise: 100000 }],
                totalBudgetPaise: 100000,
                executionRoadmap: [
                    { heading: "Repair", description: "Install cover", startTime: "09:00", endTime: "15:00", order: 0 },
                ],
                submittedAt: new Date(),
            },
            {
                _id: unselectedProp1Id,
                issueId: issue1Id,
                providerId: provider2Id,
                providerType: ProviderType.INDIVIDUAL,
                status: ProposalStatus.NOT_SELECTED,
                fundingType: ProposalFundingType.COMMUNITY_FUNDING,
                issueSnapshot: { title: "Fix Ward 9 Drain", description: "Broken drain cover" },
                estimatedTeamSize: 3,
                estimatedDurationHours: 10,
                budgetItems: [{ heading: "Labor", amountPaise: 110000 }],
                totalBudgetPaise: 110000,
                executionRoadmap: [
                    { heading: "Repair", description: "Install cover", startTime: "09:00", endTime: "15:00", order: 0 },
                ],
                submittedAt: new Date(),
            },
        ]);

        await IssueModel.create({
            _id: issue1Id,
            createdBy: reporterId,
            title: "Fix Ward 9 Drain",
            description: "Broken drain cover near main road",
            category: categoryId,
            images: [{ key: "issues/drain.jpg", url: "https://old.example.com/drain.jpg", originalName: "drain.jpg", mimeType: "image/jpeg", size: 500 }],
            visibility: IssueVisibility.PUBLIC,
            location: { address: "Ward 9 Main Rd", city: "Kochi", coordinates: { latitude: 9.93, longitude: 76.26 } },
            status: IssueStatus.FUNDRAISING,
            selectedProposalId: selectedProp1Id,
            proposalSelectedAt: new Date(),
            fundingSnapshot: {
                fundingType: ProposalFundingType.COMMUNITY_FUNDING,
                providerBudgetPaise: 100000,
                platformFeeRatePercent: 5,
                platformFeePaise: 5000,
                fundingTargetPaise: 105000,
                amountRaisedPaise: 0,
                reservedAmountPaise: 105000,
                operationalSupportPercent: 30, // Historical custom snapshot split (not default 20/80)
                finalReleasePercent: 70,
                operationalSupportPaise: 30000,
                finalReleasePaise: 70000,
                selectedProposalId: selectedProp1Id,
                selectedAt: new Date(),
            },
        });

        const donationPartialId = new Types.ObjectId();
        const donationFinalId = new Types.ObjectId();
        createdDonationIds.push(donationPartialId, donationFinalId);
        const piPartial = `pi_partial_${Date.now()}`;
        const piFinal = `pi_final_${Date.now()}`;

        await DonationModel.insertMany([
            {
                _id: donationPartialId,
                issueId: issue1Id,
                userId: reporterId,
                donorName: "Citizen Reporter",
                donorEmail: "donor@test.com",
                isAnonymous: false,
                amountPaise: 50000,
                currency: "inr",
                status: DonationStatus.PENDING,
                stripePaymentIntentId: piPartial,
            },
            {
                _id: donationFinalId,
                issueId: issue1Id,
                userId: donor2Id,
                donorName: "Second Donor",
                donorEmail: "donor2@test.com",
                isAnonymous: false,
                amountPaise: 55000,
                currency: "inr",
                status: DonationStatus.PENDING,
                stripePaymentIntentId: piFinal,
            },
        ]);

        const webhookUseCase = new HandleStripeWebhookUseCase(
            donationRepo,
            issueRepo,
            stripeService,
            fundsRepo,
            proposalRepo,
            notificationRepo
        );

        // 1a. Partial donation does NOT notify provider
        stripeService.registerMockEvent("sig_partial", {
            id: `evt_p_${Date.now()}`,
            type: "payment_intent.succeeded",
            data: {
                object: {
                    id: piPartial,
                    amount: 50000,
                    currency: "inr",
                    created: Math.floor(Date.now() / 1000),
                    metadata: { donationId: donationPartialId.toString(), issueId: issue1Id.toString() },
                } as unknown as Stripe.PaymentIntent,
            },
        } as unknown as Stripe.Event);

        await webhookUseCase.execute("{}", "sig_partial");
        const notifsAfterPartial = await NotificationModel.find({ issueId: issue1Id, type: NotificationType.GOAL_REACHED });
        assert.equal(notifsAfterPartial.length, 0, "Partial donation must not create GOAL_REACHED notification");

        // 1b. Final donation transitions to GOAL_REACHED and notifies ONLY selected provider
        stripeService.registerMockEvent("sig_final", {
            id: `evt_f_${Date.now()}`,
            type: "payment_intent.succeeded",
            data: {
                object: {
                    id: piFinal,
                    amount: 55000,
                    currency: "inr",
                    created: Math.floor(Date.now() / 1000),
                    metadata: { donationId: donationFinalId.toString(), issueId: issue1Id.toString() },
                } as unknown as Stripe.PaymentIntent,
            },
        } as unknown as Stripe.Event);

        await webhookUseCase.execute("{}", "sig_final");
        // Replay same webhook -> must NOT duplicate notification
        await webhookUseCase.execute("{}", "sig_final");

        const issue1AfterGoal = await IssueModel.findById(issue1Id);
        assert.equal(issue1AfterGoal?.status, IssueStatus.GOAL_REACHED);

        const goalNotifs = await NotificationModel.find({ issueId: issue1Id, type: NotificationType.GOAL_REACHED });
        assert.equal(goalNotifs.length, 1, "Must create exactly 1 GOAL_REACHED notification");
        assert.equal(goalNotifs[0]!.recipientId.toString(), provider1Id.toString());
        assert(goalNotifs[0]!.message.includes("Fix Ward 9 Drain"));

        const unselectedNotifs = await NotificationModel.find({
            issueId: issue1Id,
            recipientId: provider2Id,
            type: NotificationType.GOAL_REACHED,
        });
        assert.equal(unselectedNotifs.length, 0, "Unselected provider must not be notified");
        console.log("  ✓ GOAL_REACHED webhook notification & idempotency verified");

        // 1c. Outbox fallback: failing notification repo must NOT roll back payment, and outbox retry delivers it
        const outboxIssueId = new Types.ObjectId();
        const outboxPropId = new Types.ObjectId();
        const outboxDonationId = new Types.ObjectId();
        createdIssueIds.push(outboxIssueId);
        createdProposalIds.push(outboxPropId);
        createdDonationIds.push(outboxDonationId);
        const piOutbox = `pi_outbox_${Date.now()}`;

        await ProposalModel.create({
            _id: outboxPropId,
            issueId: outboxIssueId,
            providerId: provider1Id,
            providerType: ProviderType.NGO,
            status: ProposalStatus.SELECTED,
            fundingType: ProposalFundingType.COMMUNITY_FUNDING,
            issueSnapshot: { title: "Outbox Resilience Issue", description: "Desc" },
            estimatedTeamSize: 2,
            estimatedDurationHours: 4,
            budgetItems: [{ heading: "Supplies", amountPaise: 50000 }],
            totalBudgetPaise: 50000,
            executionRoadmap: [{ heading: "Work", description: "Do work", startTime: "10:00", endTime: "14:00", order: 0 }],
            submittedAt: new Date(),
        });

        await IssueModel.create({
            _id: outboxIssueId,
            createdBy: reporterId,
            title: "Outbox Resilience Issue",
            description: "Testing notification failure isolation",
            category: categoryId,
            images: [],
            visibility: IssueVisibility.PUBLIC,
            location: { address: "Street 1", city: "Kochi", coordinates: { latitude: 9.9, longitude: 76.2 } },
            status: IssueStatus.FUNDRAISING,
            selectedProposalId: outboxPropId,
            proposalSelectedAt: new Date(),
            fundingSnapshot: {
                fundingType: ProposalFundingType.COMMUNITY_FUNDING,
                providerBudgetPaise: 50000,
                platformFeeRatePercent: 5,
                platformFeePaise: 2500,
                fundingTargetPaise: 52500,
                amountRaisedPaise: 0,
                reservedAmountPaise: 52500,
                operationalSupportPercent: 20,
                finalReleasePercent: 80,
                operationalSupportPaise: 10000,
                finalReleasePaise: 40000,
                selectedProposalId: outboxPropId,
                selectedAt: new Date(),
            },
        });

        await DonationModel.create({
            _id: outboxDonationId,
            issueId: outboxIssueId,
            userId: reporterId,
            donorName: "Citizen Reporter",
            donorEmail: "donor@test.com",
            isAnonymous: false,
            amountPaise: 52500,
            currency: "inr",
            status: DonationStatus.PENDING,
            stripePaymentIntentId: piOutbox,
        });

        const failingNotificationRepo: INotificationRepository = {
            create: async () => {
                throw new Error("Simulated transient notification DB failure");
            },
            createMany: async () => [],
            findByRecipientPaginated: async () => ({ items: [], pagination: { page: 1, pageSize: 10, totalItems: 0, totalPages: 1 } }),
            countUnread: async () => 0,
            markAsRead: async () => null,
            markAllAsRead: async () => 0,
            existsForRecipientIssueAndType: async () => false,
        };

        const webhookWithFailingNotif = new HandleStripeWebhookUseCase(
            donationRepo,
            issueRepo,
            stripeService,
            fundsRepo,
            proposalRepo,
            failingNotificationRepo
        );

        stripeService.registerMockEvent("sig_outbox", {
            id: `evt_outbox_${Date.now()}`,
            type: "payment_intent.succeeded",
            data: {
                object: {
                    id: piOutbox,
                    amount: 52500,
                    currency: "inr",
                    created: Math.floor(Date.now() / 1000),
                    metadata: { donationId: outboxDonationId.toString(), issueId: outboxIssueId.toString() },
                } as unknown as Stripe.PaymentIntent,
            },
        } as unknown as Stripe.Event);

        await webhookWithFailingNotif.execute("{}", "sig_outbox");

        const outboxIssueDoc = await IssueModel.findById(outboxIssueId);
        const outboxDonationDoc = await DonationModel.findById(outboxDonationId);
        assert.equal(outboxDonationDoc?.status, DonationStatus.SUCCEEDED, "Donation must remain SUCCEEDED even if notification fails");
        assert.equal(outboxIssueDoc?.status, IssueStatus.GOAL_REACHED, "Issue must remain GOAL_REACHED even if notification fails");

        const pendingOutbox = await NotificationOutboxModel.findOne({ issueId: outboxIssueId });
        assert(pendingOutbox, "Failed notification must be recorded in NotificationOutbox");
        assert.equal(pendingOutbox.status, "PENDING");

        // Force nextAttemptAt to past and run outbox processor with working repo
        await NotificationOutboxModel.updateOne({ _id: pendingOutbox._id }, { $set: { nextAttemptAt: new Date(Date.now() - 1000) } });
        const outboxProcessor = new NotificationOutboxService(notificationRepo);
        const processed = await outboxProcessor.processPending();
        assert(processed.sent >= 1, "Outbox processor must deliver queued GOAL_REACHED notification");

        const recoveredNotifs = await NotificationModel.find({ issueId: outboxIssueId, type: NotificationType.GOAL_REACHED });
        assert.equal(recoveredNotifs.length, 1);
        const updatedOutboxDoc = await NotificationOutboxModel.findById(pendingOutbox._id);
        assert.equal(updatedOutboxDoc?.status, "SENT");
        console.log("  ✓ Outbox fallback & recovery verified without rolling back payment");

        // ------------------------------------------------------------------
        // 2. Provider Goal Reached Listing
        // ------------------------------------------------------------------
        const issueOtherProviderId = new Types.ObjectId();
        const propOtherProviderId = new Types.ObjectId();
        const issueNgoGoalReachedId = new Types.ObjectId();
        const propNgoId = new Types.ObjectId();
        const issuePlannedId = new Types.ObjectId();
        const propPlannedId = new Types.ObjectId();
        createdIssueIds.push(issueOtherProviderId, issueNgoGoalReachedId, issuePlannedId);
        createdProposalIds.push(propOtherProviderId, propNgoId, propPlannedId);

        await ProposalModel.insertMany([
            {
                _id: propOtherProviderId,
                issueId: issueOtherProviderId,
                providerId: provider2Id,
                providerType: ProviderType.INDIVIDUAL,
                status: ProposalStatus.SELECTED,
                fundingType: ProposalFundingType.COMMUNITY_FUNDING,
                issueSnapshot: { title: "Other Provider Project", description: "Desc" },
                estimatedTeamSize: 2,
                estimatedDurationHours: 4,
                budgetItems: [{ heading: "Mat", amountPaise: 20000 }],
                totalBudgetPaise: 20000,
                executionRoadmap: [{ heading: "Task", description: "Desc", startTime: "09:00", endTime: "12:00", order: 0 }],
                submittedAt: new Date(),
            },
            {
                _id: propNgoId,
                issueId: issueNgoGoalReachedId,
                providerId: provider1Id,
                providerType: ProviderType.NGO,
                status: ProposalStatus.SELECTED,
                fundingType: ProposalFundingType.NGO_OWN_FUNDING,
                issueSnapshot: { title: "NGO Own Funding Issue", description: "Desc" },
                estimatedTeamSize: 4,
                estimatedDurationHours: 6,
                budgetItems: [],
                totalBudgetPaise: 0,
                executionRoadmap: [{ heading: "Task", description: "Desc", startTime: "09:00", endTime: "12:00", order: 0 }],
                submittedAt: new Date(),
            },
            {
                _id: propPlannedId,
                issueId: issuePlannedId,
                providerId: provider1Id,
                providerType: ProviderType.NGO,
                status: ProposalStatus.SELECTED,
                fundingType: ProposalFundingType.COMMUNITY_FUNDING,
                issueSnapshot: { title: "Already Planned Issue", description: "Desc" },
                estimatedTeamSize: 4,
                estimatedDurationHours: 6,
                budgetItems: [{ heading: "Mat", amountPaise: 40000 }],
                totalBudgetPaise: 40000,
                executionRoadmap: [{ heading: "Task", description: "Desc", startTime: "09:00", endTime: "12:00", order: 0 }],
                submittedAt: new Date(),
            },
        ]);

        await IssueModel.insertMany([
            {
                _id: issueOtherProviderId,
                createdBy: reporterId,
                title: "Other Provider Project",
                description: "Should not appear for provider 1",
                category: categoryId,
                images: [],
                visibility: IssueVisibility.PUBLIC,
                location: { address: "Addr 2", city: "Kochi", coordinates: { latitude: 9.9, longitude: 76.2 } },
                status: IssueStatus.GOAL_REACHED,
                selectedProposalId: propOtherProviderId,
                fundingSnapshot: {
                    fundingType: ProposalFundingType.COMMUNITY_FUNDING,
                    providerBudgetPaise: 20000,
                    platformFeeRatePercent: 5,
                    platformFeePaise: 1000,
                    fundingTargetPaise: 21000,
                    amountRaisedPaise: 21000,
                    selectedProposalId: propOtherProviderId,
                    selectedAt: new Date(),
                },
            },
            {
                _id: issueNgoGoalReachedId,
                createdBy: reporterId,
                title: "NGO Own Funding Issue",
                description: "Should be excluded because NGO_OWN_FUNDING",
                category: categoryId,
                images: [],
                visibility: IssueVisibility.PUBLIC,
                location: { address: "Addr 3", city: "Kochi", coordinates: { latitude: 9.9, longitude: 76.2 } },
                status: IssueStatus.GOAL_REACHED,
                isCommunityIssue: true, // Even if isCommunityIssue is true, fundingType != COMMUNITY_FUNDING must exclude it!
                selectedProposalId: propNgoId,
                fundingSnapshot: {
                    fundingType: ProposalFundingType.NGO_OWN_FUNDING,
                    providerBudgetPaise: 0,
                    platformFeeRatePercent: 0,
                    platformFeePaise: 0,
                    fundingTargetPaise: 0,
                    amountRaisedPaise: 0,
                    selectedProposalId: propNgoId,
                    selectedAt: new Date(),
                },
            },
            {
                _id: issuePlannedId,
                createdBy: reporterId,
                title: "Already Planned Issue",
                description: "Excluded because PLANNED",
                category: categoryId,
                images: [],
                visibility: IssueVisibility.PUBLIC,
                location: { address: "Addr 4", city: "Kochi", coordinates: { latitude: 9.9, longitude: 76.2 } },
                status: IssueStatus.PLANNED,
                selectedProposalId: propPlannedId,
                fundingSnapshot: {
                    fundingType: ProposalFundingType.COMMUNITY_FUNDING,
                    providerBudgetPaise: 40000,
                    platformFeeRatePercent: 5,
                    platformFeePaise: 2000,
                    fundingTargetPaise: 42000,
                    amountRaisedPaise: 42000,
                    selectedProposalId: propPlannedId,
                    selectedAt: new Date(),
                },
            },
        ]);

        const getProviderGoalReached = new GetProviderGoalReachedUseCase(issueRepo, storageService);
        const provider1Page1 = await getProviderGoalReached.execute(provider1Id.toString(), 1, 1);
        assert.equal(provider1Page1.items.length, 1);
        assert.equal(provider1Page1.pagination.totalItems, 2, "Provider 1 has 2 GOAL_REACHED community-funded issues (issue1 & outboxIssue)");
        assert.equal(provider1Page1.pagination.totalPages, 2);

        const provider1All = await getProviderGoalReached.execute(provider1Id.toString(), 1, 10);
        const returnedIds = provider1All.items.map((i) => i.id);
        assert(returnedIds.includes(issue1Id.toString()));
        assert(returnedIds.includes(outboxIssueId.toString()));
        assert(!returnedIds.includes(issueOtherProviderId.toString()), "Other provider's project must be excluded");
        assert(!returnedIds.includes(issueNgoGoalReachedId.toString()), "NGO_OWN_FUNDING project must be excluded");
        assert(!returnedIds.includes(issuePlannedId.toString()), "PLANNED project must be excluded");
        console.log("  ✓ Provider Goal Reached listing, isolation & pagination verified");

        // ------------------------------------------------------------------
        // 3. Expected Start Date Submission & Admin Notifications
        // ------------------------------------------------------------------
        const submitDateUseCase = new SubmitExpectedStartDateUseCase(
            issueRepo,
            proposalRepo,
            notificationRepo,
            userRepo
        );

        const yesterdayStr = addDaysUtcStr(-1);
        const todayStr = addDaysUtcStr(0);
        const futureStr = addDaysUtcStr(5);
        const updatedFutureStr = addDaysUtcStr(8);

        // 3a. Past date rejected (Zod validator & UseCase)
        const zodPast = submitExpectedStartDateSchema.safeParse({ expectedStartDate: yesterdayStr });
        assert.equal(zodPast.success, false, "Zod schema must reject past date");

        const zodInvalidCal = submitExpectedStartDateSchema.safeParse({ expectedStartDate: "2026-02-30" });
        assert.equal(zodInvalidCal.success, false, "Zod schema must reject invalid calendar date 2026-02-30");

        await assert.rejects(
            () => submitDateUseCase.execute(issue1Id.toString(), provider1Id.toString(), yesterdayStr),
            /past/i
        );

        // 3b. Wrong provider rejected
        await assert.rejects(
            () => submitDateUseCase.execute(issue1Id.toString(), provider2Id.toString(), futureStr),
            /selected service provider/i
        );

        // 3c. Invalid status / NGO funding rejected
        await assert.rejects(
            () => submitDateUseCase.execute(issuePlannedId.toString(), provider1Id.toString(), futureStr),
            /GOAL_REACHED/i
        );
        await assert.rejects(
            () => submitDateUseCase.execute(issueNgoGoalReachedId.toString(), provider1Id.toString(), futureStr),
            /community-funded/i
        );

        // 3d. Today is allowed & issue stays GOAL_REACHED (no plannedAt, no wallet)
        const afterTodaySubmit = await submitDateUseCase.execute(issue1Id.toString(), provider1Id.toString(), todayStr);
        assert.equal(afterTodaySubmit.status, IssueStatus.GOAL_REACHED, "Status MUST remain GOAL_REACHED");
        assert.equal(afterTodaySubmit.executionDetails?.expectedStartDate?.slice(0, 10), todayStr);
        assert(afterTodaySubmit.executionDetails?.expectedStartDateSubmittedAt, "expectedStartDateSubmittedAt must be recorded");
        assert.equal(afterTodaySubmit.executionDetails?.plannedAt, undefined, "plannedAt must NOT be set");

        const walletForProvider = await ProviderWalletModel.findOne({ providerUserId: provider1Id });
        assert.equal(walletForProvider, null, "No provider wallet must be created or credited");

        // Admin notifications created ONLY for active ADMIN users (including admin1, admin2), NOT blockedAdmin, reporter, or provider
        const expectedAdminIds = await userRepo.findAdminIds();
        let adminDateNotifs = await NotificationModel.find({
            issueId: issue1Id,
            type: NotificationType.EXPECTED_START_DATE_SUBMITTED,
        });
        assert.equal(
            adminDateNotifs.length,
            expectedAdminIds.length,
            "All active admins must be notified"
        );
        const adminNotifRecipients = adminDateNotifs.map((n) => n.recipientId.toString());
        assert(adminNotifRecipients.includes(admin1Id.toString()));
        assert(adminNotifRecipients.includes(admin2Id.toString()));
        assert(!adminNotifRecipients.includes(blockedAdminId.toString()));
        assert(!adminNotifRecipients.includes(reporterId.toString()));
        assert(!adminNotifRecipients.includes(provider1Id.toString()));
        assert(adminDateNotifs[0]!.message.includes("CleanWater Civic Org"), "Message must include provider display name");
        assert(adminDateNotifs[0]!.message.includes("Fix Ward 9 Drain"), "Message must include issue title");
        assert(adminDateNotifs[0]!.message.includes(todayStr), "Message must include submitted date");

        // 3e. Resubmitting the SAME date does not create duplicate admin notifications
        await submitDateUseCase.execute(issue1Id.toString(), provider1Id.toString(), todayStr);
        adminDateNotifs = await NotificationModel.find({
            issueId: issue1Id,
            type: NotificationType.EXPECTED_START_DATE_SUBMITTED,
        });
        assert.equal(adminDateNotifs.length, expectedAdminIds.length, "Resubmitting unchanged date must not duplicate admin notifications");

        // 3f. Updating to a new date while still GOAL_REACHED updates the saved date and notifies admins
        const afterUpdate = await submitDateUseCase.execute(issue1Id.toString(), provider1Id.toString(), updatedFutureStr);
        assert.equal(afterUpdate.status, IssueStatus.GOAL_REACHED);
        assert.equal(afterUpdate.executionDetails?.expectedStartDate?.slice(0, 10), updatedFutureStr);
        adminDateNotifs = await NotificationModel.find({
            issueId: issue1Id,
            type: NotificationType.EXPECTED_START_DATE_SUBMITTED,
        });
        assert.equal(adminDateNotifs.length, expectedAdminIds.length * 2, "Updating to a new date must notify admins");

        // 3g. Concurrent status change throws 409 CONFLICT and creates NO notification
        const countBeforeConflict = adminDateNotifs.length;
        const originalFindById = issueRepo.findById.bind(issueRepo);
        const concurrentMockRepo: typeof issueRepo = Object.create(issueRepo);
        concurrentMockRepo.findById = async (id: string) => {
            const found = await originalFindById(id);
            if (found && id === issuePlannedId.toString()) {
                return { ...found, status: IssueStatus.GOAL_REACHED };
            }
            return found;
        };
        const concurrentSubmitUseCase = new SubmitExpectedStartDateUseCase(
            concurrentMockRepo,
            proposalRepo,
            notificationRepo,
            userRepo
        );
        await assert.rejects(
            () => concurrentSubmitUseCase.execute(issuePlannedId.toString(), provider1Id.toString(), futureStr),
            (err: { statusCode?: number; message?: string }) =>
                err.statusCode === 409 && /concurrent/i.test(err.message || "")
        );
        const notifsAfterConflict = await NotificationModel.find({
            issueId: issuePlannedId,
            type: NotificationType.EXPECTED_START_DATE_SUBMITTED,
        });
        assert.equal(notifsAfterConflict.length, 0, "Failed/conflicting update must not create admin notification");
        const countAfterConflict = (await NotificationModel.find({ issueId: issue1Id, type: NotificationType.EXPECTED_START_DATE_SUBMITTED })).length;
        assert.equal(countAfterConflict, countBeforeConflict);
        console.log("  ✓ Expected start date validation, non-transition, updates, concurrency & admin notifications verified");

        // ------------------------------------------------------------------
        // 4. Admin Fund Releases Listing & Authorization
        // ------------------------------------------------------------------
        const getAdminFundReleases = new GetAdminFundReleasesUseCase(issueRepo, storageService);
        const fundReleases = await getAdminFundReleases.execute(1, 10, { search: "Ward 9" });
        assert.equal(fundReleases.items.length, 1, "Only issue1 (GOAL_REACHED + expectedStartDate submitted) should match");
        const frItem = fundReleases.items[0]!;
        assert.equal(frItem.id, issue1Id.toString());
        assert.equal(frItem.status, IssueStatus.GOAL_REACHED);
        assert.equal(frItem.selectedProvider?.displayName, "CleanWater Civic Org");
        assert.equal(frItem.selectedProvider?.organizationName, "CleanWater Civic Org");
        assert.equal(frItem.executionDetails?.expectedStartDate?.slice(0, 10), updatedFutureStr);
        // Verify historical snapshot percentages/amounts (30/70) are preserved verbatim
        assert.equal(frItem.fundingSnapshot?.operationalSupportPercent, 30);
        assert.equal(frItem.fundingSnapshot?.finalReleasePercent, 70);
        assert.equal(frItem.fundingSnapshot?.operationalSupportPaise, 30000);
        assert.equal(frItem.fundingSnapshot?.finalReleasePaise, 70000);

        // Verify outboxIssue (GOAL_REACHED WITHOUT expectedStartDate) is excluded from Admin Fund Releases
        const allFundReleases = await getAdminFundReleases.execute(1, 50);
        const allFundIds = allFundReleases.items.map((i) => i.id);
        assert(!allFundIds.includes(outboxIssueId.toString()), "GOAL_REACHED without expectedStartDate must be excluded");
        assert(!allFundIds.includes(issuePlannedId.toString()), "PLANNED issues must be excluded");

        // Verify authorizeRoles(Role.ADMIN) rejects non-admin user
        assert.throws(
            () =>
                authorizeRoles(Role.ADMIN)(
                    { user: { userId: provider1Id.toString(), roles: [Role.USER, Role.SERVICE_PROVIDER] } } as never,
                    {} as never,
                    (() => {}) as never
                ),
            (err: { statusCode?: number }) => err.statusCode === 403
        );
        console.log("  ✓ Admin Fund Releases listing, snapshot integrity & role protection verified");

        console.log("\nALL GOAL REACHED & EXPECTED START DATE TESTS PASSED!");
    } finally {
        await cleanupTestJanFixFundsLedger({
            issueIds: createdIssueIds,
            donationIds: createdDonationIds,
        });
        await Promise.all([
            NotificationOutboxModel.deleteMany({ issueId: { $in: createdIssueIds } }),
            NotificationModel.deleteMany({ issueId: { $in: createdIssueIds } }),
            DonationModel.deleteMany({ _id: { $in: createdDonationIds } }),
            ProposalModel.deleteMany({ _id: { $in: createdProposalIds } }),
            IssueModel.deleteMany({ _id: { $in: createdIssueIds } }),
            UserModel.deleteMany({ _id: { $in: createdUserIds } }),
            CategoryModel.deleteMany({ _id: { $in: createdCategoryIds } }),
        ]);
        await mongoose.disconnect();
    }
}

runTests().catch((err) => {
    console.error("Test failed:", err);
    process.exit(1);
});
