import assert from "node:assert/strict";
import path from "node:path";
import mongoose, { Types } from "mongoose";
import dotenv from "dotenv";

dotenv.config({ path: path.resolve(process.cwd(), "backend/.env") });
dotenv.config();

import { IssueStatus } from "../domain/enums/IssueStatus.ts";
import { ExecutionStatus } from "../domain/enums/ExecutionStatus.ts";
import { IssueVisibility } from "../domain/enums/IssueVisibility.ts";
import { ProposalFundingType } from "../domain/enums/ProposalFundingType.ts";
import { ProposalStatus } from "../domain/enums/ProposalStatus.ts";
import { ProviderType } from "../domain/enums/ProviderType.ts";
import { NotificationType } from "../domain/enums/NotificationType.ts";
import { DonationStatus } from "../domain/enums/DonationStatus.ts";
import { PaymentProvider } from "../domain/enums/PaymentProvider.ts";
import { Role } from "../domain/enums/Role.ts";
import { AuthProvider } from "../domain/enums/AuthProvider.ts";
import { AccountStatus } from "../domain/enums/AccountStatus.ts";
import { ApplicationStatus } from "../domain/enums/ApplicationStatus.ts";
import { ProviderStatus } from "../domain/enums/ProviderStatus.ts";
import type { IStorageService } from "../application/services/IStorageService.ts";

import { IssueModel } from "../infrastructure/models/IssueModel.ts";
import { UserModel } from "../infrastructure/models/UserModel.ts";
import { CategoryModel } from "../infrastructure/models/CategoryModel.ts";
import { ProposalModel } from "../infrastructure/models/ProposalModel.ts";
import { ProviderWalletModel } from "../infrastructure/models/ProviderWalletModel.ts";
import { ProviderWalletTransactionModel } from "../infrastructure/models/ProviderWalletTransactionModel.ts";
import { NotificationModel } from "../infrastructure/models/NotificationModel.ts";
import { NotificationOutboxModel } from "../infrastructure/models/NotificationOutboxModel.ts";
import { DonationModel } from "../infrastructure/models/DonationModel.ts";
import { PrivateIssueMemberModel } from "../infrastructure/models/PrivateIssueMemberModel.ts";

import { IssueRepository } from "../infrastructure/repositories/IssueRepository.ts";
import { ProposalRepository } from "../infrastructure/repositories/ProposalRepository.ts";
import { ProviderWalletRepository } from "../infrastructure/repositories/ProviderWalletRepository.ts";
import { NotificationRepository } from "../infrastructure/repositories/NotificationRepository.ts";
import { UserRepository } from "../infrastructure/repositories/UserRepository.ts";
import { PrivateIssueMemberRepository } from "../infrastructure/repositories/PrivateIssueMemberRepository.ts";

import { ReleaseOperationalSupportUseCase } from "../application/use-cases/issue/ReleaseOperationalSupportUseCase.ts";
import { SubmitIssuePermissionUseCase } from "../application/use-cases/issue/SubmitIssuePermissionUseCase.ts";
import { ReviewIssuePermissionUseCase } from "../application/use-cases/issue/ReviewIssuePermissionUseCase.ts";
import { SubmitExpectedStartDateUseCase } from "../application/use-cases/issue/SubmitExpectedStartDateUseCase.ts";
import { RequestWorkPostponementUseCase } from "../application/use-cases/issue/RequestWorkPostponementUseCase.ts";
import { ReviewWorkPostponementUseCase } from "../application/use-cases/issue/ReviewWorkPostponementUseCase.ts";
import { RescheduleWorkUseCase } from "../application/use-cases/issue/RescheduleWorkUseCase.ts";
import { StartWorkExecutionUseCase } from "../application/use-cases/issue/StartWorkExecutionUseCase.ts";
import { SubmitCompletionProofUseCase } from "../application/use-cases/issue/SubmitCompletionProofUseCase.ts";
import { ReviewIssueCompletionUseCase } from "../application/use-cases/issue/ReviewIssueCompletionUseCase.ts";
import { GetIssueByIdUseCase } from "../application/use-cases/issue/GetIssueByIdUseCase.ts";
import { GetProviderAssignedWorkUseCase } from "../application/use-cases/provider/GetProviderAssignedWorkUseCase.ts";
import { GetAdminAwaitingCompletionUseCase } from "../application/use-cases/admin/GetAdminAwaitingCompletionUseCase.ts";
import { DelayedWorkDetectorService } from "../application/services/DelayedWorkDetectorService.ts";
import { authorizeRoles } from "../presentation/middlewares/roleMiddleware.ts";
import {
    requestPostponementSchema,
    rescheduleWorkSchema,
} from "../presentation/validators/provider/workSchedulingValidator.ts";
import { reviewPostponementSchema } from "../presentation/validators/admin/reviewPostponementValidator.ts";
import { resolveSafeTestMongoUri } from "./helpers/janFixFundsTestHelper.ts";

class MockStorageService implements IStorageService {
    async upload() {
        return {
            key: "issues/postponement-evidence/mock.pdf",
            originalName: "mock.pdf",
            mimeType: "application/pdf",
            size: 1200,
            url: "https://example.com/mock.pdf",
        };
    }
    async getPresignedUrl(key: string) {
        return `https://signed.example.com/${key}`;
    }
    async delete() {}
}

async function runTests() {
    console.log("=== JanFix Provider Work Scheduling & Postponement Tests ===");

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
        DonationModel.init(),
        PrivateIssueMemberModel.init(),
    ]);

    const issueRepo = new IssueRepository();
    const proposalRepo = new ProposalRepository();
    const walletRepo = new ProviderWalletRepository();
    const notificationRepo = new NotificationRepository();
    const userRepo = new UserRepository();
    const memberRepo = new PrivateIssueMemberRepository();
    const storageService = new MockStorageService();

    const createdCategoryIds: Types.ObjectId[] = [];
    const createdUserIds: Types.ObjectId[] = [];
    const createdIssueIds: Types.ObjectId[] = [];
    const createdProposalIds: Types.ObjectId[] = [];
    const createdDonationIds: Types.ObjectId[] = [];

    const ts = Date.now();

    try {
        const category = await CategoryModel.create({
            name: `Work Schedule Test ${ts}`,
            description: "Schedule test category",
            isActive: true,
        });
        createdCategoryIds.push(category._id);

        const reporter = await UserModel.create({
            fullName: "Reporter User",
            email: `reporter_ws_${ts}@test.com`,
            password: "Password123!",
            roles: [Role.USER],
            activeMode: "USER",
            isVerified: true,
            authProvider: AuthProvider.LOCAL,
            accountStatus: AccountStatus.ACTIVE,
        });

        const donor = await UserModel.create({
            fullName: "Donor User",
            email: `donor_ws_${ts}@test.com`,
            password: "Password123!",
            roles: [Role.USER],
            activeMode: "USER",
            isVerified: true,
            authProvider: AuthProvider.LOCAL,
            accountStatus: AccountStatus.ACTIVE,
        });

        const admin = await UserModel.create({
            fullName: "Admin Reviewer",
            email: `admin_ws_${ts}@test.com`,
            password: "Password123!",
            roles: [Role.ADMIN],
            activeMode: "USER",
            isVerified: true,
            authProvider: AuthProvider.LOCAL,
            accountStatus: AccountStatus.ACTIVE,
        });

        const provider1 = await UserModel.create({
            fullName: "Selected Provider",
            email: `provider1_ws_${ts}@test.com`,
            password: "Password123!",
            roles: [Role.USER, Role.SERVICE_PROVIDER],
            activeMode: "SERVICE_PROVIDER",
            isVerified: true,
            authProvider: AuthProvider.LOCAL,
            accountStatus: AccountStatus.ACTIVE,
            providerProfile: {
                identity: { providerType: ProviderType.NGO, providerName: "Civic Fix NGO" },
                documents: {},
                workPreferences: {},
                status: {
                    applicationStatus: ApplicationStatus.APPROVED,
                    providerStatus: ProviderStatus.ACTIVE,
                    submittedAt: new Date(),
                },
            },
        });

        const otherProvider = await UserModel.create({
            fullName: "Other Provider",
            email: `provider2_ws_${ts}@test.com`,
            password: "Password123!",
            roles: [Role.USER, Role.SERVICE_PROVIDER],
            activeMode: "SERVICE_PROVIDER",
            isVerified: true,
            authProvider: AuthProvider.LOCAL,
            accountStatus: AccountStatus.ACTIVE,
            providerProfile: {
                identity: { providerType: ProviderType.INDIVIDUAL, providerName: "Other Works" },
                documents: {},
                workPreferences: {},
                status: {
                    applicationStatus: ApplicationStatus.APPROVED,
                    providerStatus: ProviderStatus.ACTIVE,
                    submittedAt: new Date(),
                },
            },
        });

        createdUserIds.push(reporter._id, donor._id, admin._id, provider1._id, otherProvider._id);

        const releaseUseCase = new ReleaseOperationalSupportUseCase(
            issueRepo,
            proposalRepo,
            walletRepo,
            notificationRepo,
            userRepo
        );
        const requestPostponeUseCase = new RequestWorkPostponementUseCase(
            issueRepo,
            proposalRepo,
            notificationRepo,
            userRepo
        );
        const reviewPostponeUseCase = new ReviewWorkPostponementUseCase(
            issueRepo,
            proposalRepo,
            notificationRepo,
            userRepo
        );
        const rescheduleUseCase = new RescheduleWorkUseCase(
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
        const delayDetector = new DelayedWorkDetectorService(
            proposalRepo,
            notificationRepo,
            userRepo
        );

        const sampleProofDoc = {
            key: "issues/postponement-evidence/rain-alert.pdf",
            url: "https://s3.example.com/rain-alert.pdf",
            originalName: "rain-alert.pdf",
            mimeType: "application/pdf",
            size: 2048,
        };

        const seedGoalReachedIssue = async (opts: {
            title: string;
            dateStr?: string;
            startTime?: string;
            omitStartDate?: boolean;
        }) => {
            const issueId = new Types.ObjectId();
            const proposalId = new Types.ObjectId();
            const donationId = new Types.ObjectId();

            await ProposalModel.create({
                _id: proposalId,
                issueId,
                providerId: provider1._id,
                providerType: ProviderType.NGO,
                fundingType: ProposalFundingType.COMMUNITY_FUNDING,
                issueSnapshot: { title: opts.title, description: "Desc" },
                estimatedTeamSize: 4,
                estimatedDurationHours: 6,
                budgetItems: [{ heading: "Gear", amountPaise: 500000 }],
                totalBudgetPaise: 500000,
                executionRoadmap: [
                    {
                        heading: "Setup",
                        description: "Prepare site",
                        startTime: opts.startTime ?? "09:00",
                        endTime: "13:00",
                        order: 0,
                    },
                ],
                status: ProposalStatus.SELECTED,
                submittedAt: new Date(),
            });
            createdProposalIds.push(proposalId);

            await IssueModel.create({
                _id: issueId,
                createdBy: reporter._id,
                title: opts.title,
                description: "Desc",
                category: category._id,
                images: [],
                visibility: IssueVisibility.PUBLIC,
                location: {
                    address: "10 MG Road",
                    city: "Bengaluru",
                    coordinates: { latitude: 12.97, longitude: 77.59 },
                },
                status: IssueStatus.GOAL_REACHED,
                selectedProposalId: proposalId,
                proposalSelectedAt: new Date(),
                goalReachedAt: new Date(),
                fundingSnapshot: {
                    fundingType: ProposalFundingType.COMMUNITY_FUNDING,
                    providerBudgetPaise: 500000,
                    platformFeeRatePercent: 5,
                    platformFeePaise: 25000,
                    fundingTargetPaise: 525000,
                    amountRaisedPaise: 525000,
                    operationalSupportPercent: 20,
                    finalReleasePercent: 80,
                    operationalSupportPaise: 100000,
                    finalReleasePaise: 400000,
                    selectedProposalId: proposalId,
                    selectedAt: new Date(),
                },
                executionDetails: opts.omitStartDate
                    ? {}
                    : {
                        expectedStartDate: new Date(`${opts.dateStr ?? "2030-01-15"}T00:00:00.000Z`),
                        expectedStartDateSubmittedAt: new Date(),
                    },
            });
            createdIssueIds.push(issueId);

            await DonationModel.create({
                _id: donationId,
                issueId,
                userId: donor._id,
                donorName: "Donor User",
                amountPaise: 525000,
                currency: "inr",
                status: DonationStatus.SUCCEEDED,
                paymentProvider: PaymentProvider.STRIPE,
                isAnonymous: false,
                paidAt: new Date(),
            });
            createdDonationIds.push(donationId);

            return { issueId: issueId.toString(), proposalId: proposalId.toString() };
        };

        // -----------------------------------------------------------------
        // 1-3: Initial schedule derives from expectedStartDate + executionRoadmap[0].startTime
        //      in Asia/Kolkata, and invalid/missing schedule prevents release.
        // -----------------------------------------------------------------
        const badTimeIssue = await seedGoalReachedIssue({
            title: `Invalid Time ${ts}`,
            dateStr: "2030-01-15",
            startTime: "invalid-time",
        });
        await assert.rejects(
            () => releaseUseCase.execute(badTimeIssue.issueId, admin._id.toString()),
            (err: unknown) => (err as { statusCode?: number }).statusCode === 400,
            "Invalid roadmap startTime must prevent operational support release"
        );

        const missingDateIssue = await seedGoalReachedIssue({
            title: `Missing Date ${ts}`,
            omitStartDate: true,
        });
        await assert.rejects(
            () => releaseUseCase.execute(missingDateIssue.issueId, admin._id.toString()),
            (err: unknown) => (err as { statusCode?: number }).statusCode === 400,
            "Missing expectedStartDate must prevent operational support release"
        );

        const mainIssue = await seedGoalReachedIssue({
            title: `Main Scheduled Project ${ts}`,
            dateStr: "2030-06-15",
            startTime: "09:00",
        });
        const releaseRes = await releaseUseCase.execute(mainIssue.issueId, admin._id.toString());
        assert.equal(releaseRes.issue.status, IssueStatus.PLANNED);
        assert.equal(releaseRes.issue.executionDetails?.executionStatus, ExecutionStatus.UPCOMING);
        // 2030-06-15 09:00 IST == 2030-06-15T03:30:00.000Z
        const expectedUtcIso = "2030-06-15T03:30:00.000Z";
        assert.equal(
            releaseRes.issue.executionDetails?.originalSchedule?.scheduledStartAt,
            expectedUtcIso,
            "Original schedule must convert Asia/Kolkata 09:00 to 03:30 UTC"
        );
        assert.equal(
            releaseRes.issue.executionDetails?.activeSchedule?.scheduledStartAt,
            expectedUtcIso
        );
        assert.equal(releaseRes.issue.executionDetails?.originalSchedule?.timezone, "Asia/Kolkata");
        console.log("  ✓ Tests 1-3: Original schedule Asia/Kolkata derivation & invalid schedule rejection verified");

        // -----------------------------------------------------------------
        // 4-7: Postponement window [T-24h, T), mandatory reason/proof, provider ownership
        // -----------------------------------------------------------------
        const scheduledMs = new Date(expectedUtcIso).getTime();

        // > 24h before start -> rejected
        await assert.rejects(
            () =>
                requestPostponeUseCase.execute({
                    issueId: mainIssue.issueId,
                    providerUserId: provider1._id.toString(),
                    reason: "Heavy rain forecast across the ward area.",
                    proofDocument: sampleProofDoc,
                    serverNow: new Date(scheduledMs - 24 * 60 * 60 * 1000 - 1000),
                }),
            (err: unknown) => (err as { statusCode?: number }).statusCode === 400,
            "Postponement request before T-24h must be rejected"
        );

        // At or after T -> rejected
        await assert.rejects(
            () =>
                requestPostponeUseCase.execute({
                    issueId: mainIssue.issueId,
                    providerUserId: provider1._id.toString(),
                    reason: "Heavy rain forecast across the ward area.",
                    proofDocument: sampleProofDoc,
                    serverNow: new Date(scheduledMs),
                }),
            (err: unknown) => (err as { statusCode?: number }).statusCode === 400,
            "Postponement request at or after T must be rejected"
        );

        // Non-selected provider -> 403
        await assert.rejects(
            () =>
                requestPostponeUseCase.execute({
                    issueId: mainIssue.issueId,
                    providerUserId: otherProvider._id.toString(),
                    reason: "Heavy rain forecast across the ward area.",
                    proofDocument: sampleProofDoc,
                    serverNow: new Date(scheduledMs - 12 * 60 * 60 * 1000),
                }),
            (err: unknown) => (err as { statusCode?: number }).statusCode === 403,
            "Non-selected provider must be rejected with 403"
        );

        // Zod mandatory reason & proof check
        assert.equal(requestPostponementSchema.safeParse({ reason: "short", proofDocument: sampleProofDoc }).success, false);
        assert.equal(requestPostponementSchema.safeParse({ reason: "Valid detailed reason here" }).success, false);

        // Exactly at T - 24h -> allowed!
        const postponeReq1 = await requestPostponeUseCase.execute({
            issueId: mainIssue.issueId,
            providerUserId: provider1._id.toString(),
            reason: "Severe monsoon warning issued by local municipality.",
            proofDocument: sampleProofDoc,
            serverNow: new Date(scheduledMs - 24 * 60 * 60 * 1000),
        });
        assert.equal(
            postponeReq1.executionDetails?.executionStatus,
            ExecutionStatus.POSTPONEMENT_REQUESTED
        );
        assert.equal(postponeReq1.executionDetails?.activePostponementRequest?.status, "PENDING");

        // Second request while PENDING -> 409
        await assert.rejects(
            () =>
                requestPostponeUseCase.execute({
                    issueId: mainIssue.issueId,
                    providerUserId: provider1._id.toString(),
                    reason: "Another duplicate postponement request.",
                    proofDocument: sampleProofDoc,
                    serverNow: new Date(scheduledMs - 10 * 60 * 60 * 1000),
                }),
            (err: unknown) => (err as { statusCode?: number }).statusCode === 409
        );

        // Pending postponement request MUST be excluded from delayed detection even well after T+30m
        const detectorWhilePending = await delayDetector.processOnce(
            new Date(scheduledMs + 2 * 60 * 60 * 1000)
        );
        const reloadedWhilePending = await IssueModel.findById(mainIssue.issueId).lean();
        assert.equal(
            reloadedWhilePending?.executionDetails?.executionStatus,
            ExecutionStatus.POSTPONEMENT_REQUESTED,
            "Pending postponement request must never be marked DELAYED"
        );
        assert.equal(detectorWhilePending.markedDelayed, 0);
        console.log("  ✓ Tests 4-7 & 17: 24h window, mandatory fields, ownership, and delay exclusion verified");

        // -----------------------------------------------------------------
        // 8-10: Admin-only review, mandatory message, rejection & approval
        // -----------------------------------------------------------------
        const adminGuard = authorizeRoles(Role.ADMIN);
        assert.throws(
            () =>
                adminGuard(
                    { user: { userId: provider1._id.toString(), roles: [Role.SERVICE_PROVIDER] } } as never,
                    {} as never,
                    () => {}
                ),
            (err: unknown) => (err as { statusCode?: number }).statusCode === 403
        );
        assert.equal(reviewPostponementSchema.safeParse({ decision: "APPROVE", decisionMessage: "" }).success, false);
        assert.equal(reviewPostponementSchema.safeParse({ decision: "REJECT", decisionMessage: "   " }).success, false);

        // Reject first request -> restores UPCOMING and preserves activeSchedule
        const rejectedRes = await reviewPostponeUseCase.execute({
            issueId: mainIssue.issueId,
            adminUserId: admin._id.toString(),
            decision: "REJECT",
            decisionMessage: "Weather alert expired; proceed as originally scheduled.",
            serverNow: new Date(scheduledMs - 10 * 60 * 60 * 1000),
        });
        assert.equal(rejectedRes.executionDetails?.executionStatus, ExecutionStatus.UPCOMING);
        assert.equal(rejectedRes.executionDetails?.activeSchedule?.scheduledStartAt, expectedUtcIso);

        // Second postponement request (repeatable!) and APPROVE -> POSTPONED
        await requestPostponeUseCase.execute({
            issueId: mainIssue.issueId,
            providerUserId: provider1._id.toString(),
            reason: "Updated municipal road closure certificate attached.",
            proofDocument: sampleProofDoc,
            serverNow: new Date(scheduledMs - 6 * 60 * 60 * 1000),
        });
        const approvedRes = await reviewPostponeUseCase.execute({
            issueId: mainIssue.issueId,
            adminUserId: admin._id.toString(),
            decision: "APPROVE",
            decisionMessage: "Approved due to verified municipal road closure.",
            serverNow: new Date(scheduledMs - 5 * 60 * 60 * 1000),
        });
        assert.equal(approvedRes.executionDetails?.executionStatus, ExecutionStatus.POSTPONED);
        assert.equal(approvedRes.executionDetails?.postponementHistory?.length, 2);

        // Verify both reporter & donor received WORK_POSTPONEMENT_APPROVED (repeatable notification check)
        const approvedNotifs = await NotificationModel.find({
            issueId: mainIssue.issueId,
            type: NotificationType.WORK_POSTPONEMENT_APPROVED,
        }).lean();
        assert(
            approvedNotifs.some((n) => n.recipientId.toString() === provider1._id.toString()) &&
                approvedNotifs.some((n) => n.recipientId.toString() === reporter._id.toString()) &&
                approvedNotifs.some((n) => n.recipientId.toString() === donor._id.toString()),
            "Provider, reporter, and donor must all be notified on postponement approval"
        );
        console.log("  ✓ Tests 8-10: Admin-only review, mandatory message, rejection & approval verified");

        // -----------------------------------------------------------------
        // 11-13: Rescheduling requires POSTPONED, must be future, becomes active immediately, preserves originalSchedule
        // -----------------------------------------------------------------
        const nowBeforeReschedule = new Date("2030-06-15T01:00:00.000Z");
        const replacementRoadmap = [
            {
                heading: "Drainage Clearance",
                description: "Clear silt and debris",
                startTime: "10:30",
                endTime: "14:00",
                order: 0,
            },
            {
                heading: "Final Inspection",
                description: "Verify flow and cleanup",
                startTime: "14:00",
                endTime: "17:30",
                order: 1,
            },
        ];

        // Past schedule rejected
        await assert.rejects(
            () =>
                rescheduleUseCase.execute({
                    issueId: mainIssue.issueId,
                    providerUserId: provider1._id.toString(),
                    scheduledDate: "2030-06-14",
                    executionRoadmap: replacementRoadmap,
                    serverNow: nowBeforeReschedule,
                }),
            (err: unknown) => (err as { statusCode?: number }).statusCode === 400
        );
        // Overlapping roadmap items rejected by validator & use case
        assert.equal(
            rescheduleWorkSchema.safeParse({
                scheduledDate: "2030-06-20",
                executionRoadmap: [
                    { heading: "A", description: "A", startTime: "09:00", endTime: "12:00", order: 0 },
                    { heading: "B", description: "B", startTime: "11:00", endTime: "13:00", order: 1 },
                ],
            }).success,
            false
        );
        assert.equal(
            rescheduleWorkSchema.safeParse({
                scheduledDate: "2020-01-01",
                executionRoadmap: replacementRoadmap,
            }).success,
            false
        );

        const rescheduledRes = await rescheduleUseCase.execute({
            issueId: mainIssue.issueId,
            providerUserId: provider1._id.toString(),
            scheduledDate: "2030-06-20",
            executionRoadmap: replacementRoadmap,
            serverNow: nowBeforeReschedule,
        });
        assert.equal(rescheduledRes.executionDetails?.executionStatus, ExecutionStatus.RESCHEDULED);
        // 2030-06-20 10:30 IST == 2030-06-20T05:00:00.000Z ; completion 17:30 IST == 2030-06-20T12:00:00.000Z
        const rescheduledUtcIso = "2030-06-20T05:00:00.000Z";
        const rescheduledCompletionUtcIso = "2030-06-20T12:00:00.000Z";
        assert.equal(
            rescheduledRes.executionDetails?.activeSchedule?.scheduledStartAt,
            rescheduledUtcIso
        );
        assert.equal(
            rescheduledRes.executionDetails?.activeSchedule?.scheduledCompletionAt,
            rescheduledCompletionUtcIso
        );
        assert.equal(rescheduledRes.executionDetails?.activeSchedule?.version, 2);
        assert.equal(rescheduledRes.executionDetails?.activeSchedule?.executionRoadmap.length, 2);
        assert.equal(
            rescheduledRes.executionDetails?.originalSchedule?.scheduledStartAt,
            expectedUtcIso,
            "Original proposal schedule must never change when rescheduled"
        );

        // Selected Proposal original roadmap document must remain completely untouched
        const persistedProposalAfterReschedule = await ProposalModel.findById(mainIssue.proposalId).lean();
        assert.equal(
            persistedProposalAfterReschedule?.executionRoadmap.length,
            1,
            "Proposal.executionRoadmap must remain immutable when provider reschedules"
        );
        assert.equal(persistedProposalAfterReschedule?.executionRoadmap[0]?.startTime, "09:00");
        assert.equal(persistedProposalAfterReschedule?.executionRoadmap[0]?.endTime, "13:00");

        // Rescheduling when not POSTPONED must be rejected
        await assert.rejects(
            () =>
                rescheduleUseCase.execute({
                    issueId: mainIssue.issueId,
                    providerUserId: provider1._id.toString(),
                    scheduledDate: "2030-06-21",
                    executionRoadmap: replacementRoadmap,
                    serverNow: nowBeforeReschedule,
                }),
            (err: unknown) => (err as { statusCode?: number }).statusCode === 400
        );
        console.log("  ✓ Tests 11-13: Rescheduling full roadmap, validation & immutable original proposal verified");

        // -----------------------------------------------------------------
        // 14-15: Starting work before scheduled time fails; starting at/after succeeds
        // -----------------------------------------------------------------
        const rescheduledMs = new Date(rescheduledUtcIso).getTime();
        await assert.rejects(
            () =>
                startWorkUseCase.execute({
                    issueId: mainIssue.issueId,
                    providerUserId: provider1._id.toString(),
                    serverNow: new Date(rescheduledMs - 60_000),
                }),
            (err: unknown) => (err as { statusCode?: number }).statusCode === 400,
            "Starting work before active scheduled time must be rejected"
        );

        const startedRes = await startWorkUseCase.execute({
            issueId: mainIssue.issueId,
            providerUserId: provider1._id.toString(),
            serverNow: new Date(rescheduledMs),
        });
        assert.equal(startedRes.executionDetails?.executionStatus, ExecutionStatus.ONGOING);
        assert.equal(startedRes.executionDetails?.actualStartedAt, rescheduledUtcIso);

        // Duplicate start rejected
        await assert.rejects(
            () =>
                startWorkUseCase.execute({
                    issueId: mainIssue.issueId,
                    providerUserId: provider1._id.toString(),
                    serverNow: new Date(rescheduledMs + 5000),
                }),
            (err: unknown) => (err as { statusCode?: number }).statusCode === 409
        );
        console.log("  ✓ Tests 14-15: Work commencement boundary & duplicate protection verified");

        // -----------------------------------------------------------------
        // 16, 18, 19: Delayed detection after 30m grace, idempotency, concurrency, start after delay
        // -----------------------------------------------------------------
        const delayIssue = await seedGoalReachedIssue({
            title: `Delayed Detection Issue ${ts}`,
            dateStr: "2030-07-01",
            startTime: "08:00",
        });
        const delayRelease = await releaseUseCase.execute(delayIssue.issueId, admin._id.toString());
        const delayStartMs = new Date(
            delayRelease.issue.executionDetails!.activeSchedule!.scheduledStartAt
        ).getTime();

        // At +29m -> still UPCOMING
        await delayDetector.processOnce(new Date(delayStartMs + 29 * 60 * 1000));
        const beforeGraceDoc = await IssueModel.findById(delayIssue.issueId).lean();
        assert.equal(beforeGraceDoc?.executionDetails?.executionStatus, ExecutionStatus.UPCOMING);

        // At +30m -> marked DELAYED
        const run1 = await delayDetector.processOnce(new Date(delayStartMs + 30 * 60 * 1000));
        assert.equal(run1.markedDelayed, 1);
        const afterGraceDoc = await IssueModel.findById(delayIssue.issueId).lean();
        assert.equal(afterGraceDoc?.executionDetails?.executionStatus, ExecutionStatus.DELAYED);

        // Repeated worker execution -> idempotent, zero duplicate notifications
        const delayNotifCountBefore = await NotificationModel.countDocuments({
            issueId: delayIssue.issueId,
            type: NotificationType.WORK_DELAYED,
        });
        const run2 = await delayDetector.processOnce(new Date(delayStartMs + 35 * 60 * 1000));
        assert.equal(run2.markedDelayed, 0);
        const delayNotifCountAfter = await NotificationModel.countDocuments({
            issueId: delayIssue.issueId,
            type: NotificationType.WORK_DELAYED,
        });
        assert.equal(delayNotifCountAfter, delayNotifCountBefore, "Repeated cron must not duplicate WORK_DELAYED notifications");

        // Provider can still start work after it becomes DELAYED
        const startedAfterDelay = await startWorkUseCase.execute({
            issueId: delayIssue.issueId,
            providerUserId: provider1._id.toString(),
            serverNow: new Date(delayStartMs + 45 * 60 * 1000),
        });
        assert.equal(startedAfterDelay.executionDetails?.executionStatus, ExecutionStatus.ONGOING);

        // Concurrent StartWork vs DelayDetector race safety
        const raceIssue = await seedGoalReachedIssue({
            title: `Concurrent Race Issue ${ts}`,
            dateStr: "2030-07-05",
            startTime: "10:00",
        });
        const raceRelease = await releaseUseCase.execute(raceIssue.issueId, admin._id.toString());
        const raceStartMs = new Date(
            raceRelease.issue.executionDetails!.activeSchedule!.scheduledStartAt
        ).getTime();
        const raceNow = new Date(raceStartMs + 35 * 60 * 1000);

        await Promise.allSettled([
            startWorkUseCase.execute({
                issueId: raceIssue.issueId,
                providerUserId: provider1._id.toString(),
                serverNow: raceNow,
            }),
            delayDetector.processOnce(raceNow),
        ]);
        const raceDoc = await IssueModel.findById(raceIssue.issueId).lean();
        assert(
            raceDoc?.executionDetails?.executionStatus === ExecutionStatus.ONGOING ||
                raceDoc?.executionDetails?.executionStatus === ExecutionStatus.DELAYED,
            "Concurrent transition must leave a single valid state"
        );
        console.log("  ✓ Tests 16, 18, 19: Delay grace boundary, idempotency, start-after-delay & concurrency verified");

        // -----------------------------------------------------------------
        // 20-22: Public privacy, legacy issues safety & completion workflow intact
        // -----------------------------------------------------------------
        const getPublicIssueUseCase = new GetIssueByIdUseCase(
            issueRepo,
            storageService,
            proposalRepo,
            userRepo,
            memberRepo
        );
        const publicView = await getPublicIssueUseCase.execute(
            mainIssue.issueId,
            reporter._id.toString(),
            [Role.USER]
        );
        assert.equal(publicView.executionDetails?.activePostponementRequest, undefined, "Public view must hide postponement request");
        assert.equal(publicView.executionDetails?.postponementHistory, undefined, "Public view must hide postponement history");

        const adminView = await getPublicIssueUseCase.execute(
            mainIssue.issueId,
            admin._id.toString(),
            [Role.ADMIN]
        );
        assert(adminView.executionDetails?.activePostponementRequest, "Admin view includes postponement details");
        assert(
            adminView.executionDetails?.activePostponementRequest?.proofDocument.url.startsWith("https://signed.example.com/"),
            "Admin view must receive refreshed signed URL"
        );

        // Assigned work query & Admin Awaiting Completion filtering
        const getAssignedUseCase = new GetProviderAssignedWorkUseCase(storageService);
        const assignedList = await getAssignedUseCase.execute(provider1._id.toString(), 1, 20, {
            search: String(ts),
        });
        assert(assignedList.issues.some((i) => i.id === mainIssue.issueId));

        const getAwaitingUseCase = new GetAdminAwaitingCompletionUseCase(issueRepo, storageService);
        const awaitingOngoing = await getAwaitingUseCase.execute(1, 20, {
            search: String(ts),
            executionStatus: "ONGOING",
        });
        assert(awaitingOngoing.items.some((i) => i.id === mainIssue.issueId));

        // Legacy PLANNED issue without schedule metadata: remains safe, flagged missing, never invented
        const legacyId = new Types.ObjectId();
        const legacyPropId = new Types.ObjectId();
        createdIssueIds.push(legacyId);
        createdProposalIds.push(legacyPropId);
        await ProposalModel.create({
            _id: legacyPropId,
            issueId: legacyId,
            providerId: provider1._id,
            providerType: ProviderType.NGO,
            fundingType: ProposalFundingType.COMMUNITY_FUNDING,
            issueSnapshot: { title: `Legacy Planned ${ts}`, description: "Legacy" },
            estimatedTeamSize: 2,
            estimatedDurationHours: 2,
            budgetItems: [{ heading: "Item", amountPaise: 10000 }],
            totalBudgetPaise: 10000,
            executionRoadmap: [{ heading: "Work", description: "Work", startTime: "09:00", endTime: "11:00", order: 0 }],
            status: ProposalStatus.SELECTED,
            submittedAt: new Date(),
        });
        await IssueModel.create({
            _id: legacyId,
            createdBy: reporter._id,
            title: `Legacy Planned ${ts}`,
            description: "Legacy",
            category: category._id,
            images: [],
            visibility: IssueVisibility.PUBLIC,
            location: { address: "Old Rd", city: "Kochi", coordinates: { latitude: 9.9, longitude: 76.2 } },
            status: IssueStatus.PLANNED,
            selectedProposalId: legacyPropId,
            fundingSnapshot: {
                fundingType: ProposalFundingType.COMMUNITY_FUNDING,
                providerBudgetPaise: 10000,
                platformFeeRatePercent: 5,
                platformFeePaise: 500,
                fundingTargetPaise: 10500,
                amountRaisedPaise: 10500,
                operationalSupportPaise: 2000,
                finalReleasePaise: 8000,
                operationalSupportReleasedAt: new Date(Date.now() - 10 * 86400000),
                selectedProposalId: legacyPropId,
                selectedAt: new Date(Date.now() - 12 * 86400000),
            },
            executionDetails: {
                expectedStartDate: new Date("2025-01-01T00:00:00.000Z"),
                plannedAt: new Date(Date.now() - 10 * 86400000),
            },
        });

        await delayDetector.processOnce(new Date("2030-08-01T00:00:00.000Z"));
        const legacyAfter = await IssueModel.findById(legacyId).lean();
        assert.equal(legacyAfter?.executionDetails?.executionStatus, undefined, "Legacy issue without timestamp must not be marked DELAYED");
        assert.equal(legacyAfter?.executionDetails?.activeSchedule, undefined, "Legacy issue must not have an invented schedule");

        const missingQueue = await getAwaitingUseCase.execute(1, 20, {
            search: String(ts),
            executionStatus: "MISSING_SCHEDULE",
        });
        assert(missingQueue.items.some((i) => i.id === legacyId.toString() && i.executionDetails?.hasMissingOrInvalidSchedule === true));

        // Completion eligibility & proof submission / rejection / atomic approval tests
        const submitCompletion = new SubmitCompletionProofUseCase(
            issueRepo,
            proposalRepo,
            notificationRepo,
            userRepo
        );
        const completionProofSample = [
            {
                key: "issues/completion-images/done.jpg",
                url: "https://example.com/done.jpg",
                mimeType: "image/jpeg",
                size: 1024,
                originalName: "done.jpg",
            },
        ];

        // 1. Before active scheduled completion time (even after original 13:00 IST endTime!): rejected
        // Rescheduled final roadmap endTime is 17:30 IST == 2030-06-20T12:00:00.000Z
        await assert.rejects(
            () =>
                submitCompletion.execute(
                    mainIssue.issueId,
                    provider1._id.toString(),
                    completionProofSample,
                    {
                        description: "Too early attempt",
                        serverNow: new Date("2030-06-20T11:59:00.000Z"),
                    }
                ),
            (err: unknown) =>
                (err as { statusCode?: number; message?: string }).statusCode === 400 &&
                /scheduled completion time/i.test((err as { message?: string }).message || "")
        );

        // 2. Non-selected provider rejected (403)
        await assert.rejects(
            () =>
                submitCompletion.execute(
                    mainIssue.issueId,
                    otherProvider._id.toString(),
                    completionProofSample,
                    { serverNow: new Date("2030-06-20T12:00:00.000Z") }
                ),
            (err: unknown) => (err as { statusCode?: number }).statusCode === 403
        );

        // 3. Starting work is mandatory before completion proof submission
        const unstartedIssue = await seedGoalReachedIssue({
            title: `Unstarted Issue ${ts}`,
            dateStr: "2030-06-05",
            startTime: "09:00",
        });
        await releaseUseCase.execute(unstartedIssue.issueId, admin._id.toString());
        await assert.rejects(
            () =>
                submitCompletion.execute(
                    unstartedIssue.issueId,
                    provider1._id.toString(),
                    completionProofSample,
                    { serverNow: new Date("2035-01-01T00:00:00.000Z") }
                ),
            (err: unknown) => (err as { statusCode?: number }).statusCode === 400
        );

        // 4. Succeeds at exact active completion threshold (17:30 IST == 12:00Z)
        const submittedCompletionRes = await submitCompletion.execute(
            mainIssue.issueId,
            provider1._id.toString(),
            completionProofSample,
            {
                description: "First completion submission with full site cleanup.",
                serverNow: new Date("2030-06-20T12:00:00.000Z"),
            }
        );
        assert.equal(submittedCompletionRes.executionDetails?.completionStatus, "PENDING");
        assert.equal(
            submittedCompletionRes.executionDetails?.completionDescription,
            "First completion submission with full site cleanup."
        );
        assert.equal(submittedCompletionRes.executionDetails?.completionReviewHistory?.length, 1);

        // Duplicate pending submission rejected (409)
        await assert.rejects(
            () =>
                submitCompletion.execute(
                    mainIssue.issueId,
                    provider1._id.toString(),
                    completionProofSample,
                    { serverNow: new Date("2030-06-20T12:05:00.000Z") }
                ),
            (err: unknown) => (err as { statusCode?: number }).statusCode === 409
        );

        // 5. Admin rejects first submission -> keeps PLANNED & no final wallet credit, allows resubmission
        const reviewCompletion = new ReviewIssueCompletionUseCase(
            issueRepo,
            proposalRepo,
            walletRepo,
            notificationRepo,
            userRepo
        );
        const rejectedCompletion = await reviewCompletion.execute({
            issueId: mainIssue.issueId,
            adminUserId: admin._id.toString(),
            decision: "REJECT",
            rejectionReason: "Need clearer wide-angle after photo.",
        });
        assert.equal(rejectedCompletion.status, IssueStatus.PLANNED);
        assert.equal(rejectedCompletion.executionDetails?.completionStatus, "REJECTED");
        const hasFinalTxAfterReject = await walletRepo.hasTransactionForIssue(
            mainIssue.issueId,
            "COMPLETION_RELEASE"
        );
        assert.equal(hasFinalTxAfterReject, false, "Rejection must not release final funds");
        const rejectNotifs = await NotificationModel.find({
            issueId: mainIssue.issueId,
            type: NotificationType.COMPLETION_PROOF_REJECTED,
        }).lean();
        assert(rejectNotifs.length >= 1, "Provider must receive COMPLETION_PROOF_REJECTED notification");

        // Resubmit valid completion proof after rejection
        await submitCompletion.execute(
            mainIssue.issueId,
            provider1._id.toString(),
            [
                ...completionProofSample,
                {
                    key: "issues/completion-images/wide.jpg",
                    url: "https://example.com/wide.jpg",
                    mimeType: "image/jpeg",
                    size: 2048,
                    originalName: "wide.jpg",
                },
            ],
            {
                description: "Resubmitted with wide-angle photo as requested.",
                serverNow: new Date("2030-06-20T12:30:00.000Z"),
            }
        );

        // 6. Admin approves completion -> atomic wallet credit, RESOLVED, review history, notifications & idempotency
        const walletBeforeFinal = await ProviderWalletModel.findOne({ providerUserId: provider1._id }).lean();
        const resolved = await reviewCompletion.execute({
            issueId: mainIssue.issueId,
            adminUserId: admin._id.toString(),
            decision: "APPROVE",
        });
        assert.equal(resolved.status, IssueStatus.RESOLVED);
        assert.equal(resolved.executionDetails?.completionStatus, "APPROVED");
        assert.equal(resolved.executionDetails?.completionReviewHistory?.length, 2);
        assert(resolved.fundingSnapshot?.finalReleaseCreditedAt, "finalReleaseCreditedAt must be recorded");

        const walletAfterFinal = await ProviderWalletModel.findOne({ providerUserId: provider1._id }).lean();
        assert.equal(
            (walletAfterFinal?.balancePaise ?? 0) - (walletBeforeFinal?.balancePaise ?? 0),
            400000,
            "Atomic approval must credit exact immutable finalReleasePaise (400000)"
        );

        // Duplicate approval rejected cleanly without double credit
        await assert.rejects(
            () =>
                reviewCompletion.execute({
                    issueId: mainIssue.issueId,
                    adminUserId: admin._id.toString(),
                    decision: "APPROVE",
                }),
            /PLANNED status|already been credited|concurrent/i
        );
        const walletAfterDuplicate = await ProviderWalletModel.findOne({ providerUserId: provider1._id }).lean();
        assert.equal(walletAfterDuplicate?.balancePaise, walletAfterFinal?.balancePaise);

        // 6b. Transaction rollback preserves consistency when wallet credit fails during final release
        const rollbackIssue = await seedGoalReachedIssue({
            title: `Final Rollback Issue ${ts}`,
            dateStr: "2020-01-10",
            startTime: "09:00",
        });
        await releaseUseCase.execute(rollbackIssue.issueId, admin._id.toString());
        await startWorkUseCase.execute({
            issueId: rollbackIssue.issueId,
            providerUserId: provider1._id.toString(),
            serverNow: new Date("2020-01-10T03:30:00.000Z"),
        });
        await submitCompletion.execute(
            rollbackIssue.issueId,
            provider1._id.toString(),
            completionProofSample,
            { serverNow: new Date("2020-01-10T08:00:00.000Z") }
        );
        const failingFinalWalletRepo: typeof walletRepo = {
            getOrCreateWallet: walletRepo.getOrCreateWallet.bind(walletRepo),
            hasTransactionForIssue: walletRepo.hasTransactionForIssue.bind(walletRepo),
            getTransactionsByProvider: walletRepo.getTransactionsByProvider.bind(walletRepo),
            getProviderWalletTotalsSummary: walletRepo.getProviderWalletTotalsSummary.bind(walletRepo),
            findAdminReleaseHistory: walletRepo.findAdminReleaseHistory.bind(walletRepo),
            getAdminReleaseTotals: walletRepo.getAdminReleaseTotals.bind(walletRepo),
            creditWalletAtomic: async () => {
                throw new Error("Simulated final release wallet failure");
            },
        };
        const failingReviewCompletion = new ReviewIssueCompletionUseCase(
            issueRepo,
            proposalRepo,
            failingFinalWalletRepo,
            notificationRepo,
            userRepo
        );
        await assert.rejects(
            () =>
                failingReviewCompletion.execute({
                    issueId: rollbackIssue.issueId,
                    adminUserId: admin._id.toString(),
                    decision: "APPROVE",
                }),
            /Simulated final release wallet failure/
        );
        const walletBeforeNgo = await ProviderWalletModel.findOne({ providerUserId: provider1._id }).lean();
        const afterRollbackIssue = await IssueModel.findById(rollbackIssue.issueId).lean();
        assert.equal(afterRollbackIssue?.status, IssueStatus.PLANNED, "Rollback must keep issue PLANNED");
        assert.equal(afterRollbackIssue?.executionDetails?.completionStatus, "PENDING");
        assert.equal(afterRollbackIssue?.fundingSnapshot?.finalReleaseCreditedAt, undefined);

        // 7. NGO own-funded completion resolves issue without creating community wallet credit
        const ngoIssueId = new Types.ObjectId();
        const ngoPropId = new Types.ObjectId();
        createdIssueIds.push(ngoIssueId);
        createdProposalIds.push(ngoPropId);
        await ProposalModel.create({
            _id: ngoPropId,
            issueId: ngoIssueId,
            providerId: provider1._id,
            providerType: ProviderType.NGO,
            fundingType: ProposalFundingType.NGO_OWN_FUNDING,
            issueSnapshot: { title: `NGO Work ${ts}`, description: "Self-funded" },
            estimatedTeamSize: 3,
            estimatedDurationHours: 4,
            budgetItems: [],
            totalBudgetPaise: 0,
            executionRoadmap: [
                { heading: "NGO Work", description: "Self-funded drive", startTime: "09:00", endTime: "12:00", order: 0 },
            ],
            status: ProposalStatus.SELECTED,
            submittedAt: new Date(),
        });
        await IssueModel.create({
            _id: ngoIssueId,
            createdBy: reporter._id,
            title: `NGO Work ${ts}`,
            description: "Self-funded",
            category: category._id,
            images: [],
            visibility: IssueVisibility.PUBLIC,
            location: { address: "NGO Park", city: "Kochi", coordinates: { latitude: 9.9, longitude: 76.2 } },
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
                expectedStartDate: new Date("2025-05-01T00:00:00.000Z"),
                executionStatus: ExecutionStatus.ONGOING,
                actualStartedAt: new Date("2025-05-01T03:30:00.000Z"),
                actualStartedBy: provider1._id,
                completionProofs: completionProofSample,
                completionSubmittedAt: new Date("2025-05-01T07:00:00.000Z"),
                completionStatus: "PENDING",
            },
        });
        const ngoResolved = await reviewCompletion.execute({
            issueId: ngoIssueId.toString(),
            adminUserId: admin._id.toString(),
            decision: "APPROVE",
        });
        assert.equal(ngoResolved.status, IssueStatus.RESOLVED);
        assert.equal(
            await walletRepo.hasTransactionForIssue(ngoIssueId.toString(), "COMPLETION_RELEASE"),
            false,
            "NGO own-funded approval must not create community COMPLETION_RELEASE credit"
        );
        const walletAfterNgo = await ProviderWalletModel.findOne({ providerUserId: provider1._id }).lean();
        assert.equal(walletAfterNgo?.balancePaise, walletBeforeNgo?.balancePaise);

        const resolvedPublic = await getPublicIssueUseCase.execute(
            mainIssue.issueId,
            reporter._id.toString(),
            [Role.USER]
        );
        assert.equal(resolvedPublic.status, IssueStatus.RESOLVED);
        assert.equal(resolvedPublic.executionDetails?.executionStatus, undefined, "Resolved issue must not report ONGOING execution status");

        console.log("  ✓ Tests 20-26: Completion eligibility, rejection/resubmission, atomic final release & NGO isolation verified");

        // =========================================================================
        // TEST 27: Complete NGO_OWN_FUNDING lifecycle (NOC -> PLANNED -> schedule ->
        //          24h postponement -> reschedule v2 -> stale v1 guard -> 30m delay ->
        //          work start -> completion -> admin reject/resubmit/approve)
        // =========================================================================
        const ngoLifecycleId = new Types.ObjectId();
        const ngoLifecyclePropId = new Types.ObjectId();
        createdIssueIds.push(ngoLifecycleId);
        createdProposalIds.push(ngoLifecyclePropId);

        await ProposalModel.create({
            _id: ngoLifecyclePropId,
            issueId: ngoLifecycleId,
            providerId: provider1._id,
            providerType: ProviderType.NGO,
            fundingType: ProposalFundingType.NGO_OWN_FUNDING,
            issueSnapshot: { title: `NGO Full Lifecycle ${ts}`, description: "Own-funded lifecycle" },
            estimatedTeamSize: 4,
            estimatedDurationHours: 3,
            budgetItems: [],
            totalBudgetPaise: 0,
            executionRoadmap: [
                {
                    heading: "Site Mobilization",
                    description: "Deploy team & tools",
                    startTime: "09:00",
                    endTime: "12:00",
                    order: 0,
                },
            ],
            status: ProposalStatus.SELECTED,
            submittedAt: new Date(),
        });

        await IssueModel.create({
            _id: ngoLifecycleId,
            createdBy: reporter._id,
            title: `NGO Full Lifecycle ${ts}`,
            description: "Own-funded lifecycle",
            category: category._id,
            images: [],
            visibility: IssueVisibility.PUBLIC,
            location: { address: "NGO Square", city: "Kochi", coordinates: { latitude: 9.9, longitude: 76.2 } },
            status: IssueStatus.PERMISSION_PENDING,
            selectedProposalId: ngoLifecyclePropId,
            fundingSnapshot: {
                fundingType: ProposalFundingType.NGO_OWN_FUNDING,
                providerBudgetPaise: 0,
                platformFeeRatePercent: 5,
                platformFeePaise: 0,
                fundingTargetPaise: 0,
                amountRaisedPaise: 0,
                selectedProposalId: ngoLifecyclePropId,
                selectedAt: new Date(),
            },
        });

        const submitNocUseCase = new SubmitIssuePermissionUseCase(issueRepo, proposalRepo, notificationRepo, userRepo);
        const reviewNocUseCase = new ReviewIssuePermissionUseCase(issueRepo, proposalRepo, notificationRepo);
        const submitExpectedStartDateUseCase = new SubmitExpectedStartDateUseCase(
            issueRepo,
            proposalRepo,
            notificationRepo,
            userRepo
        );

        await submitNocUseCase.execute({
            issueId: ngoLifecycleId.toString(),
            providerUserId: provider1._id.toString(),
            authorityName: "Corporation",
            document: {
                key: "issues/noc/ngo-life.pdf",
                originalName: "ngo-life.pdf",
                mimeType: "application/pdf",
                size: 1024,
                url: "https://example.com/ngo-life.pdf",
            },
        });
        const ngoAfterNoc = await reviewNocUseCase.execute({
            issueId: ngoLifecycleId.toString(),
            adminUserId: admin._id.toString(),
            decision: "APPROVE",
        });
        assert.equal(ngoAfterNoc.status, IssueStatus.PLANNED);
        assert.equal(ngoAfterNoc.executionDetails?.executionStatus, ExecutionStatus.UPCOMING);
        assert(ngoAfterNoc.executionDetails?.plannedAt);

        // Future calendar dates so tests work reliably regardless of current wall clock
        const dayPlus2 = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
        const dayPlus5 = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

        const scheduledNgo = await submitExpectedStartDateUseCase.execute(
            ngoLifecycleId.toString(),
            provider1._id.toString(),
            dayPlus2
        );
        assert.equal(scheduledNgo.executionDetails?.activeSchedule?.version, 1);
        assert.equal(scheduledNgo.executionDetails?.originalSchedule?.version, 1);
        const v1StartMs = new Date(scheduledNgo.executionDetails!.activeSchedule!.scheduledStartAt).getTime();

        // Duplicate SubmitExpectedStartDate must be rejected once activeSchedule exists
        await assert.rejects(
            () =>
                submitExpectedStartDateUseCase.execute(
                    ngoLifecycleId.toString(),
                    provider1._id.toString(),
                    dayPlus5
                ),
            /already been activated/i
        );

        // Assigned work & Awaiting Completion queries include scheduled NGO project
        const ngoAssigned = await getAssignedUseCase.execute(provider1._id.toString(), 1, 20, {
            search: `NGO Full Lifecycle ${ts}`,
        });
        assert(ngoAssigned.issues.some((i) => i.id === ngoLifecycleId.toString()));
        const ngoAwaiting = await getAwaitingUseCase.execute(1, 20, {
            search: `NGO Full Lifecycle ${ts}`,
        });
        assert(ngoAwaiting.items.some((i) => i.id === ngoLifecycleId.toString()));

        // 24h postponement rule: outside [T-24h, T) rejected, inside allowed
        await assert.rejects(
            () =>
                requestPostponeUseCase.execute({
                    issueId: ngoLifecycleId.toString(),
                    providerUserId: provider1._id.toString(),
                    reason: "Too early to postpone before 24h window",
                    proofDocument: sampleProofDoc,
                    serverNow: new Date(v1StartMs - 25 * 60 * 60 * 1000),
                }),
            /24 hours/i
        );

        await requestPostponeUseCase.execute({
            issueId: ngoLifecycleId.toString(),
            providerUserId: provider1._id.toString(),
            reason: "Heavy rain forecast for site work",
            proofDocument: sampleProofDoc,
            serverNow: new Date(v1StartMs - 23 * 60 * 60 * 1000),
        });
        await reviewPostponeUseCase.execute({
            issueId: ngoLifecycleId.toString(),
            adminUserId: admin._id.toString(),
            decision: "APPROVE",
            decisionMessage: "Approved due to rain alert.",
            serverNow: new Date(v1StartMs - 22 * 60 * 60 * 1000),
        });

        // Reschedule v2
        const rescheduledNgo = await rescheduleUseCase.execute({
            issueId: ngoLifecycleId.toString(),
            providerUserId: provider1._id.toString(),
            scheduledDate: dayPlus5,
            executionRoadmap: [
                {
                    heading: "Revised Clearing Phase",
                    description: "Rescheduled full execution",
                    startTime: "14:00",
                    endTime: "17:00",
                    order: 0,
                },
            ],
            serverNow: new Date(v1StartMs - 21 * 60 * 60 * 1000),
        });
        assert.equal(rescheduledNgo.executionDetails?.executionStatus, ExecutionStatus.RESCHEDULED);
        assert.equal(rescheduledNgo.executionDetails?.activeSchedule?.version, 2);
        const v2StartMs = new Date(rescheduledNgo.executionDetails!.activeSchedule!.scheduledStartAt).getTime();
        const v2EndMs = new Date(rescheduledNgo.executionDetails!.activeSchedule!.scheduledCompletionAt).getTime();

        // Stale v1 schedule must NOT trigger DELAYED or permit premature work start
        await delayDetector.processOnce(new Date(v1StartMs + 35 * 60 * 1000));
        const afterStaleScan = await IssueModel.findById(ngoLifecycleId).lean();
        assert.equal(afterStaleScan?.executionDetails?.executionStatus, ExecutionStatus.RESCHEDULED);

        await assert.rejects(
            () =>
                startWorkUseCase.execute({
                    issueId: ngoLifecycleId.toString(),
                    providerUserId: provider1._id.toString(),
                    serverNow: new Date(v1StartMs + 5 * 60 * 1000),
                }),
            /scheduled start/i
        );

        // 30-minute delay rule on v2 activeSchedule
        await delayDetector.processOnce(new Date(v2StartMs + 29 * 60 * 1000));
        const before30m = await IssueModel.findById(ngoLifecycleId).lean();
        assert.equal(before30m?.executionDetails?.executionStatus, ExecutionStatus.RESCHEDULED);

        await delayDetector.processOnce(new Date(v2StartMs + 31 * 60 * 1000));
        const after30m = await IssueModel.findById(ngoLifecycleId).lean();
        assert.equal(after30m?.executionDetails?.executionStatus, ExecutionStatus.DELAYED);

        // Passing v2EndMs WITHOUT completion + approval must NEVER auto-complete/resolve
        await delayDetector.processOnce(new Date(v2EndMs + 2 * 60 * 60 * 1000));
        const afterEndWithoutStart = await IssueModel.findById(ngoLifecycleId).lean();
        assert.equal(afterEndWithoutStart?.status, IssueStatus.PLANNED);

        // Unauthorized provider cannot start work; selected provider can start from DELAYED; duplicate rejected
        await assert.rejects(
            () =>
                startWorkUseCase.execute({
                    issueId: ngoLifecycleId.toString(),
                    providerUserId: otherProvider._id.toString(),
                    serverNow: new Date(v2StartMs + 35 * 60 * 1000),
                }),
            /selected service provider/i
        );
        const ngoStarted = await startWorkUseCase.execute({
            issueId: ngoLifecycleId.toString(),
            providerUserId: provider1._id.toString(),
            serverNow: new Date(v2StartMs + 35 * 60 * 1000),
        });
        assert.equal(ngoStarted.executionDetails?.executionStatus, ExecutionStatus.ONGOING);
        await assert.rejects(
            () =>
                startWorkUseCase.execute({
                    issueId: ngoLifecycleId.toString(),
                    providerUserId: provider1._id.toString(),
                    serverNow: new Date(v2StartMs + 40 * 60 * 1000),
                }),
            /already been marked as started/i
        );

        // Completion unauthorized & premature checks + submit + reject + resubmit + admin approve
        await assert.rejects(
            () =>
                submitCompletion.execute(
                    ngoLifecycleId.toString(),
                    otherProvider._id.toString(),
                    completionProofSample,
                    { description: "Unauthorized", serverNow: new Date(v2EndMs + 5 * 60 * 1000) }
                ),
            /selected service provider/i
        );
        await assert.rejects(
            () =>
                submitCompletion.execute(
                    ngoLifecycleId.toString(),
                    provider1._id.toString(),
                    completionProofSample,
                    { description: "Too early", serverNow: new Date(v2EndMs - 10 * 60 * 1000) }
                ),
            /scheduled completion time/i
        );

        const submittedNgoComp = await submitCompletion.execute(
            ngoLifecycleId.toString(),
            provider1._id.toString(),
            completionProofSample,
            { description: "Initial NGO completion evidence", serverNow: new Date(v2EndMs + 5 * 60 * 1000) }
        );
        assert.equal(submittedNgoComp.status, IssueStatus.PLANNED);
        assert.equal(submittedNgoComp.executionDetails?.completionStatus, "PENDING");

        // Passing scheduled end does not resolve without admin approval
        const rejectedNgoComp = await reviewCompletion.execute({
            issueId: ngoLifecycleId.toString(),
            adminUserId: admin._id.toString(),
            decision: "REJECT",
            rejectionReason: "Need clearer after-cleanup photo.",
        });
        assert.equal(rejectedNgoComp.status, IssueStatus.PLANNED);
        assert.equal(rejectedNgoComp.executionDetails?.completionStatus, "REJECTED");

        await submitCompletion.execute(
            ngoLifecycleId.toString(),
            provider1._id.toString(),
            completionProofSample,
            { description: "Updated clear proof photo", serverNow: new Date(v2EndMs + 15 * 60 * 1000) }
        );
        const approvedNgoComp = await reviewCompletion.execute({
            issueId: ngoLifecycleId.toString(),
            adminUserId: admin._id.toString(),
            decision: "APPROVE",
        });
        assert.equal(approvedNgoComp.status, IssueStatus.RESOLVED);
        assert.equal(
            await walletRepo.hasTransactionForIssue(ngoLifecycleId.toString(), "COMPLETION_RELEASE"),
            false
        );
        console.log("  ✓ Test 27: Complete NGO_OWN_FUNDING lifecycle (schedule, 24h postpone, v2 reschedule, 30m delay, start, completion, admin review) verified");
        console.log("\nALL PROVIDER WORK SCHEDULING & POSTPONEMENT TESTS PASSED!");
    } finally {
        if (createdIssueIds.length > 0) {
            await Promise.all([
                DonationModel.deleteMany({ _id: { $in: createdDonationIds } }),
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
