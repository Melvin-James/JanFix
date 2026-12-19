import assert from "node:assert/strict";
import http from "node:http";
import path from "node:path";
import mongoose, { Types } from "mongoose";
import dotenv from "dotenv";

dotenv.config({ path: path.resolve(process.cwd(), "backend/.env") });
dotenv.config();

import app from "../app.ts";
import JwtService from "../infrastructure/services/JwtService.ts";
import { IssueStatus } from "../domain/enums/IssueStatus.ts";
import { IssueVisibility } from "../domain/enums/IssueVisibility.ts";
import { ProviderType } from "../domain/enums/ProviderType.ts";
import { ProposalStatus } from "../domain/enums/ProposalStatus.ts";
import { ProposalFundingType } from "../domain/enums/ProposalFundingType.ts";
import { ProposalWindowStatus } from "../domain/enums/ProposalWindowStatus.ts";
import { NgoParticipationMode } from "../domain/enums/NgoParticipationMode.ts";
import { Role } from "../domain/enums/Role.ts";
import { AuthProvider } from "../domain/enums/AuthProvider.ts";
import { AccountStatus } from "../domain/enums/AccountStatus.ts";
import { ApplicationStatus } from "../domain/enums/ApplicationStatus.ts";
import { ProviderStatus } from "../domain/enums/ProviderStatus.ts";

import { IssueModel } from "../infrastructure/models/IssueModel.ts";
import { CategoryModel } from "../infrastructure/models/CategoryModel.ts";
import { ProposalModel } from "../infrastructure/models/ProposalModel.ts";
import { UserModel } from "../infrastructure/models/UserModel.ts";
import { NotificationModel } from "../infrastructure/models/NotificationModel.ts";
import { NotificationOutboxModel } from "../infrastructure/models/NotificationOutboxModel.ts";
import { ProviderWalletModel } from "../infrastructure/models/ProviderWalletModel.ts";
import { ProviderWalletTransactionModel } from "../infrastructure/models/ProviderWalletTransactionModel.ts";
import { PrivateIssueMemberModel } from "../infrastructure/models/PrivateIssueMemberModel.ts";
import { CommunityActivityRegistrationModel } from "../infrastructure/models/CommunityActivityRegistrationModel.ts";

import { IssueRepository } from "../infrastructure/repositories/IssueRepository.ts";
import { ProposalRepository } from "../infrastructure/repositories/ProposalRepository.ts";
import { UserRepository } from "../infrastructure/repositories/UserRepository.ts";
import { NotificationRepository } from "../infrastructure/repositories/NotificationRepository.ts";
import { ProposalSelectionRepository } from "../infrastructure/repositories/ProposalSelectionRepository.ts";
import { ProviderWalletRepository } from "../infrastructure/repositories/ProviderWalletRepository.ts";
import { PrivateIssueMemberRepository } from "../infrastructure/repositories/PrivateIssueMemberRepository.ts";
import { CommunityActivityRegistrationRepository } from "../infrastructure/repositories/CommunityActivityRegistrationRepository.ts";

import { PrivateIssueAccessPolicy } from "../application/services/PrivateIssueAccessPolicy.ts";
import { SelectProposalUseCase } from "../application/use-cases/admin/SelectProposalUseCase.ts";
import { SubmitIssuePermissionUseCase } from "../application/use-cases/issue/SubmitIssuePermissionUseCase.ts";
import { ReviewIssuePermissionUseCase } from "../application/use-cases/issue/ReviewIssuePermissionUseCase.ts";
import { SubmitExpectedStartDateUseCase } from "../application/use-cases/issue/SubmitExpectedStartDateUseCase.ts";
import { ReleaseOperationalSupportUseCase } from "../application/use-cases/issue/ReleaseOperationalSupportUseCase.ts";
import { StartWorkExecutionUseCase } from "../application/use-cases/issue/StartWorkExecutionUseCase.ts";
import { SubmitCompletionProofUseCase } from "../application/use-cases/issue/SubmitCompletionProofUseCase.ts";
import { ReviewIssueCompletionUseCase } from "../application/use-cases/issue/ReviewIssueCompletionUseCase.ts";
import { RegisterCommunityActivityUseCase } from "../application/use-cases/issue/RegisterCommunityActivityUseCase.ts";
import { GetCommunityActivityStatusUseCase } from "../application/use-cases/issue/GetCommunityActivityStatusUseCase.ts";
import ApiError from "../shared/utils/apiError.ts";
import { HttpStatusCode } from "../shared/enums/HttpStatusCode.ts";
import { formatUtcDateOnly, getTodayUtcMidnight } from "../shared/utils/dateOnly.ts";
import { resolveSafeTestMongoUri } from "./helpers/janFixFundsTestHelper.ts";

async function runRegistrationTests() {
    console.log("=== JanFix Community Activity Registration, Lifecycle & Concurrency Test Suite ===");

    const mongoUri = resolveSafeTestMongoUri();
    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });
    console.log("Connected to MongoDB.");

    await Promise.all([
        CategoryModel.init(),
        UserModel.init(),
        ProposalModel.init(),
        IssueModel.init(),
        NotificationModel.init(),
        NotificationOutboxModel.init(),
        ProviderWalletModel.init(),
        ProviderWalletTransactionModel.init(),
        PrivateIssueMemberModel.init(),
        CommunityActivityRegistrationModel.init(),
    ]);

    const issueRepo = new IssueRepository();
    const proposalRepo = new ProposalRepository();
    const userRepo = new UserRepository();
    const notifRepo = new NotificationRepository();
    const selectionRepo = new ProposalSelectionRepository();
    const walletRepo = new ProviderWalletRepository();
    const memberRepo = new PrivateIssueMemberRepository();
    const registrationRepo = new CommunityActivityRegistrationRepository();
    const privateAccessPolicy = new PrivateIssueAccessPolicy(memberRepo);

    const selectProposalUseCase = new SelectProposalUseCase(
        selectionRepo,
        proposalRepo,
        issueRepo,
        notifRepo
    );
    const submitPermissionUseCase = new SubmitIssuePermissionUseCase(
        issueRepo,
        proposalRepo,
        notifRepo,
        userRepo
    );
    const reviewPermissionUseCase = new ReviewIssuePermissionUseCase(
        issueRepo,
        proposalRepo,
        notifRepo
    );
    const submitExpectedStartDateUseCase = new SubmitExpectedStartDateUseCase(
        issueRepo,
        proposalRepo,
        notifRepo,
        userRepo
    );
    const releaseOperationalSupportUseCase = new ReleaseOperationalSupportUseCase(
        issueRepo,
        proposalRepo,
        walletRepo,
        notifRepo,
        userRepo
    );
    const startWorkUseCase = new StartWorkExecutionUseCase(
        issueRepo,
        proposalRepo,
        notifRepo,
        userRepo
    );
    const submitCompletionUseCase = new SubmitCompletionProofUseCase(
        issueRepo,
        proposalRepo,
        notifRepo,
        userRepo
    );
    const reviewCompletionUseCase = new ReviewIssueCompletionUseCase(
        issueRepo,
        proposalRepo,
        walletRepo,
        notifRepo,
        userRepo
    );

    const registerUseCase = new RegisterCommunityActivityUseCase(
        registrationRepo,
        issueRepo,
        proposalRepo,
        privateAccessPolicy
    );

    const getStatusUseCase = new GetCommunityActivityStatusUseCase(
        registrationRepo,
        issueRepo,
        proposalRepo,
        privateAccessPolicy
    );

    const jwtService = new JwtService();
    const httpServer = http.createServer(app);
    await new Promise<void>((resolve) => httpServer.listen(0, "127.0.0.1", () => resolve()));
    const address = httpServer.address();
    assert(address && typeof address !== "string");
    const baseUrl = `http://127.0.0.1:${address.port}`;

    const createdCategoryIds: Types.ObjectId[] = [];
    const createdUserIds: Types.ObjectId[] = [];
    const createdIssueIds: Types.ObjectId[] = [];
    const createdProposalIds: Types.ObjectId[] = [];
    const createdRegistrationIds: Types.ObjectId[] = [];

    const makeAuthCookie = (userId: string, roles: Role[], activeMode: "USER" | "SERVICE_PROVIDER" = "USER") => {
        const token = jwtService.generateAccessToken(userId, roles, activeMode);
        return `accessToken=${token}`;
    };

    try {
        const categoryDoc = await CategoryModel.create({
            name: `Community Drive ${Date.now()}`,
            description: "Category for community activities",
            isActive: true,
        });
        createdCategoryIds.push(categoryDoc._id);

        const reporterId = new Types.ObjectId();
        const ngoUserId = new Types.ObjectId();
        const adminId = new Types.ObjectId();
        const volunteer1Id = new Types.ObjectId();
        const volunteer2Id = new Types.ObjectId();
        const volunteer3Id = new Types.ObjectId();
        const volunteer4Id = new Types.ObjectId();
        const volunteer5Id = new Types.ObjectId();
        const blockedUserId = new Types.ObjectId();

        await UserModel.create([
            {
                _id: reporterId,
                fullName: "Test Reporter",
                email: `reporter_${Date.now()}@janfix.org`,
                password: "hashedpassword123",
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
                activeMode: "USER",
                isVerified: true,
                roles: [Role.USER],
            },
            {
                _id: ngoUserId,
                fullName: "Clean Earth Foundation",
                email: `clean_ngo_${Date.now()}@ngo.org`,
                password: "hashedpassword123",
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
                activeMode: "SERVICE_PROVIDER",
                isVerified: true,
                roles: [Role.USER, Role.SERVICE_PROVIDER],
                providerProfile: {
                    identity: {
                        providerType: ProviderType.NGO,
                        providerName: "Clean Earth Foundation",
                    },
                    documents: {},
                    workPreferences: {},
                    status: {
                        applicationStatus: ApplicationStatus.APPROVED,
                        providerStatus: ProviderStatus.ACTIVE,
                        submittedAt: new Date(),
                    },
                    payoutDetails: {
                        accountHolderName: "Clean Earth Foundation",
                        upiId: "cleanearth@upi",
                        submittedAt: new Date(),
                    },
                },
            },
            {
                _id: adminId,
                fullName: "Moderation Admin",
                email: `admin_reg_${Date.now()}@janfix.org`,
                password: "hashedpassword123",
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
                activeMode: "USER",
                isVerified: true,
                roles: [Role.ADMIN],
            },
            {
                _id: volunteer1Id,
                fullName: "Volunteer One",
                email: `vol1_${Date.now()}@test.org`,
                password: "hashedpassword123",
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
                activeMode: "USER",
                isVerified: true,
                roles: [Role.USER],
            },
            {
                _id: volunteer2Id,
                fullName: "Volunteer Two",
                email: `vol2_${Date.now()}@test.org`,
                password: "hashedpassword123",
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
                activeMode: "USER",
                isVerified: true,
                roles: [Role.USER],
            },
            {
                _id: volunteer3Id,
                fullName: "Volunteer Three",
                email: `vol3_${Date.now()}@test.org`,
                password: "hashedpassword123",
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
                activeMode: "USER",
                isVerified: true,
                roles: [Role.USER],
            },
            {
                _id: volunteer4Id,
                fullName: "Volunteer Four",
                email: `vol4_${Date.now()}@test.org`,
                password: "hashedpassword123",
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
                activeMode: "USER",
                isVerified: true,
                roles: [Role.USER],
            },
            {
                _id: volunteer5Id,
                fullName: "Volunteer Five",
                email: `vol5_${Date.now()}@test.org`,
                password: "hashedpassword123",
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
                activeMode: "USER",
                isVerified: true,
                roles: [Role.USER],
            },
            {
                _id: blockedUserId,
                fullName: "Blocked User",
                email: `blocked_${Date.now()}@test.org`,
                password: "hashedpassword123",
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.BLOCKED,
                activeMode: "USER",
                isVerified: true,
                roles: [Role.USER],
            },
        ]);
        createdUserIds.push(
            reporterId,
            ngoUserId,
            adminId,
            volunteer1Id,
            volunteer2Id,
            volunteer3Id,
            volunteer4Id,
            volunteer5Id,
            blockedUserId
        );

        console.log("✓ Test setup completed: Created Category, Users, Admin, NGO Provider, and Volunteers.");

        async function createOpenCommunityActivity(options: {
            capacity: number;
            requiresCommunityChat: boolean;
            fundingType?: ProposalFundingType;
            visibility?: IssueVisibility;
            approvePermission?: boolean;
        }) {
            const fundingType = options.fundingType ?? ProposalFundingType.COMMUNITY_FUNDING;
            const visibility = options.visibility ?? IssueVisibility.PUBLIC;
            const approvePermission = options.approvePermission ?? true;

            const issueDoc = await IssueModel.create({
                createdBy: reporterId,
                title: `Community Park Cleanup ${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                description: "Hands-on civic park rejuvenation initiative.",
                category: categoryDoc._id,
                visibility,
                location: {
                    address: "City Park East, Sector 5",
                    coordinates: { latitude: 12.9716, longitude: 77.5946 },
                },
                status: IssueStatus.VERIFIED,
                proposalDeadlineAt: new Date(Date.now() - 10000),
                proposalWindowStatus: ProposalWindowStatus.OPEN,
            });
            createdIssueIds.push(issueDoc._id);

            const proposal = await ProposalModel.create({
                issueId: issueDoc._id,
                providerId: ngoUserId,
                providerType: ProviderType.NGO,
                status: ProposalStatus.SUBMITTED,
                fundingType,
                issueSnapshot: { title: issueDoc.title, description: issueDoc.description },
                estimatedTeamSize: 5,
                estimatedDurationHours: 4,
                budgetItems:
                    fundingType === ProposalFundingType.COMMUNITY_FUNDING
                        ? [{ heading: "Saplings & Gloves", amountPaise: 100000 }]
                        : [],
                totalBudgetPaise: fundingType === ProposalFundingType.COMMUNITY_FUNDING ? 100000 : 0,
                executionRoadmap: [
                    {
                        heading: "Cleanup",
                        description: "Trash cleanup",
                        startTime: "08:00",
                        endTime: "12:00",
                        order: 0,
                    },
                ],
                ngoDetails: {
                    requiresFunding: fundingType === ProposalFundingType.COMMUNITY_FUNDING,
                    participationMode: NgoParticipationMode.OPEN_COMMUNITY,
                    expectedParticipants: options.capacity,
                    requiresCommunityChat: options.requiresCommunityChat,
                },
                submittedAt: new Date(),
            });
            createdProposalIds.push(proposal._id);

            const selectRes = await selectProposalUseCase.execute(
                issueDoc._id.toString(),
                proposal._id.toString()
            );
            assert.equal(selectRes.issueStatus, IssueStatus.PERMISSION_PENDING);

            if (approvePermission) {
                await submitPermissionUseCase.execute({
                    issueId: issueDoc._id.toString(),
                    providerUserId: ngoUserId.toString(),
                    authorityName: "City Municipal Authority",
                    referenceNumber: `NOC-${Date.now()}`,
                    document: {
                        key: "noc/test-permit.pdf",
                        originalName: "test-permit.pdf",
                        mimeType: "application/pdf",
                        size: 2048,
                        url: "https://example.com/test-permit.pdf",
                    },
                });
                await reviewPermissionUseCase.execute({
                    issueId: issueDoc._id.toString(),
                    adminUserId: adminId.toString(),
                    decision: "APPROVE",
                });
            }

            return { issueId: issueDoc._id.toString(), proposalId: proposal._id.toString() };
        }

        // =========================================================================
        // TEST 1: PERMISSION_PENDING (unsubmitted, pending, rejected) must reject registration
        // =========================================================================
        console.log("\n[Test 1] PERMISSION_PENDING rejects registration before authority permission approval");
        const pendingPermActivity = await createOpenCommunityActivity({
            capacity: 5,
            requiresCommunityChat: true,
            approvePermission: false,
        });

        await assert.rejects(
            () =>
                registerUseCase.execute({
                    issueId: pendingPermActivity.issueId,
                    userId: volunteer1Id.toString(),
                    phoneNumber: "9876543210",
                }),
            (err: unknown) =>
                err instanceof ApiError &&
                err.statusCode === HttpStatusCode.BAD_REQUEST &&
                err.message === "Community activity registration is currently closed"
        );

        const pendingStatus = await getStatusUseCase.execute(
            pendingPermActivity.issueId,
            volunteer1Id.toString()
        );
        assert.equal(pendingStatus.isRegistrationOpen, false, "Status must report registration closed in PERMISSION_PENDING");

        // Submit and REJECT permission -> remains PERMISSION_PENDING and registration stays closed
        await submitPermissionUseCase.execute({
            issueId: pendingPermActivity.issueId,
            providerUserId: ngoUserId.toString(),
            authorityName: "City Authority",
            document: {
                key: "noc/bad.pdf",
                originalName: "bad.pdf",
                mimeType: "application/pdf",
                size: 1024,
                url: "https://example.com/bad.pdf",
            },
        });
        await reviewPermissionUseCase.execute({
            issueId: pendingPermActivity.issueId,
            adminUserId: adminId.toString(),
            decision: "REJECT",
            rejectionReason: "Missing official seal",
        });

        await assert.rejects(
            () =>
                registerUseCase.execute({
                    issueId: pendingPermActivity.issueId,
                    userId: volunteer1Id.toString(),
                    phoneNumber: "9876543210",
                }),
            (err: unknown) =>
                err instanceof ApiError &&
                err.statusCode === HttpStatusCode.BAD_REQUEST &&
                err.message === "Community activity registration is currently closed"
        );
        console.log("  ✓ PERMISSION_PENDING (unsubmitted & rejected) strictly rejects registration");

        // =========================================================================
        // TEST 2: Valid user registration during eligible FUNDRAISING activity
        // =========================================================================
        console.log("\n[Test 2] Registration succeeds during eligible FUNDRAISING activity & persists phone");
        const activity1 = await createOpenCommunityActivity({
            capacity: 5,
            requiresCommunityChat: true,
        });

        const statusBeforeReg = await getStatusUseCase.execute(
            activity1.issueId,
            volunteer1Id.toString()
        );
        assert.equal(statusBeforeReg.isRegistrationOpen, true, "FUNDRAISING activity must report isRegistrationOpen: true");

        const regResult1 = await registerUseCase.execute({
            issueId: activity1.issueId,
            userId: volunteer1Id.toString(),
            phoneNumber: "+91 98765 43210",
        });

        assert.equal(regResult1.isRegistered, true);
        assert.equal(regResult1.currentParticipants, 1);
        assert.equal(regResult1.maxCapacity, 5);
        assert.equal(regResult1.remainingSlots, 4);
        assert.equal(regResult1.isRegistrationOpen, true);
        assert.equal(regResult1.requiresCommunityChat, true);

        const updatedUser1 = await UserModel.findById(volunteer1Id);
        assert.equal(updatedUser1?.phoneNumber, "9876543210", "Phone number must be normalized and persisted on User");

        const dbReg1 = await CommunityActivityRegistrationModel.findOne({
            issueId: new Types.ObjectId(activity1.issueId),
            userId: volunteer1Id,
        });
        assert(dbReg1, "Registration record must exist in DB");
        createdRegistrationIds.push(dbReg1._id);
        console.log("  ✓ FUNDRAISING registration succeeded, phone normalized & saved, DB record verified");

        // =========================================================================
        // TEST 3: Duplicate registration rejected (409), count unchanged
        // =========================================================================
        console.log("\n[Test 3] Duplicate registration rejected, count does not increment");
        await assert.rejects(
            () =>
                registerUseCase.execute({
                    issueId: activity1.issueId,
                    userId: volunteer1Id.toString(),
                    phoneNumber: "9876543210",
                }),
            (err: unknown) => err instanceof ApiError && err.statusCode === HttpStatusCode.CONFLICT
        );

        const issueAfterDup = await IssueModel.findById(activity1.issueId);
        assert.equal(issueAfterDup?.communityParticipantCount, 1);
        console.log("  ✓ Duplicate registration rejected with 409 and count unchanged");

        // =========================================================================
        // TEST 4: User can register for two different eligible community activities
        // =========================================================================
        console.log("\n[Test 4] User can register for two different community activities");
        const activity2 = await createOpenCommunityActivity({
            capacity: 10,
            requiresCommunityChat: false,
        });
        const regResultActivity2 = await registerUseCase.execute({
            issueId: activity2.issueId,
            userId: volunteer1Id.toString(),
            phoneNumber: "9876543210",
        });
        assert.equal(regResultActivity2.isRegistered, true);
        assert.equal(regResultActivity2.currentParticipants, 1);
        console.log("  ✓ Same user registered for a second distinct FUNDRAISING activity");

        // =========================================================================
        // TEST 5: GOAL_REACHED (pre-PLANNED) allows registration; transition to PLANNED closes registration;
        //         transition to RESOLVED keeps registration closed; existing records preserved
        // =========================================================================
        console.log("\n[Test 5] Pre-PLANNED (GOAL_REACHED) allows registration; PLANNED & RESOLVED reject while preserving existing registrations");
        // Simulate funding goal reached (permission already approved)
        await IssueModel.findByIdAndUpdate(activity1.issueId, {
            $set: {
                status: IssueStatus.GOAL_REACHED,
                goalReachedAt: new Date(),
                "fundingSnapshot.amountRaisedPaise": 105000,
            },
        });

        const goalReachedStatus = await getStatusUseCase.execute(
            activity1.issueId,
            volunteer2Id.toString()
        );
        assert.equal(goalReachedStatus.isRegistrationOpen, true, "GOAL_REACHED pre-PLANNED must allow registration");

        const regGoalReached = await registerUseCase.execute({
            issueId: activity1.issueId,
            userId: volunteer2Id.toString(),
            phoneNumber: "9876543211",
        });
        assert.equal(regGoalReached.isRegistered, true);
        assert.equal(regGoalReached.currentParticipants, 2);
        assert.equal(regGoalReached.remainingSlots, 3);
        console.log("  ✓ Registration succeeded during GOAL_REACHED pre-PLANNED status");

        // Transition GOAL_REACHED -> PLANNED via real SubmitExpectedStartDateUseCase + ReleaseOperationalSupportUseCase
        const todayStr = formatUtcDateOnly(getTodayUtcMidnight());
        await submitExpectedStartDateUseCase.execute(
            activity1.issueId,
            ngoUserId.toString(),
            todayStr
        );
        const releaseResult = await releaseOperationalSupportUseCase.execute(
            activity1.issueId,
            adminId.toString()
        );
        assert.equal(releaseResult.issue.status, IssueStatus.PLANNED);

        // New registration must immediately be rejected once PLANNED
        await assert.rejects(
            () =>
                registerUseCase.execute({
                    issueId: activity1.issueId,
                    userId: volunteer3Id.toString(),
                    phoneNumber: "9876543212",
                }),
            (err: unknown) =>
                err instanceof ApiError &&
                err.statusCode === HttpStatusCode.BAD_REQUEST &&
                err.message === "Community activity registration is currently closed"
        );

        // Existing participant re-submitting once PLANNED is also rejected as closed (count stays 2)
        await assert.rejects(
            () =>
                registerUseCase.execute({
                    issueId: activity1.issueId,
                    userId: volunteer1Id.toString(),
                    phoneNumber: "9876543210",
                }),
            (err: unknown) =>
                err instanceof ApiError &&
                err.statusCode === HttpStatusCode.BAD_REQUEST &&
                err.message === "Community activity registration is currently closed"
        );

        // Verify existing participants remain registered and status reflects closed for new signups
        const plannedStatusExisting = await getStatusUseCase.execute(
            activity1.issueId,
            volunteer1Id.toString()
        );
        assert.equal(plannedStatusExisting.isRegistered, true, "Existing participant must stay registered in PLANNED");
        assert(plannedStatusExisting.registeredAt, "registeredAt must remain preserved in PLANNED");
        assert.equal(plannedStatusExisting.currentParticipants, 2);
        assert.equal(plannedStatusExisting.isRegistrationOpen, false, "PLANNED must report isRegistrationOpen: false");

        const plannedStatusUnreg = await getStatusUseCase.execute(
            activity1.issueId,
            volunteer3Id.toString()
        );
        assert.equal(plannedStatusUnreg.isRegistered, false);
        assert.equal(plannedStatusUnreg.isRegistrationOpen, false);
        console.log("  ✓ Transition to PLANNED closed new registrations immediately and preserved existing participants");

        // Complete work and resolve issue -> RESOLVED via real execution workflow
        const futureCompletionNow = new Date(Date.now() + 36 * 60 * 60 * 1000);
        await startWorkUseCase.execute({
            issueId: activity1.issueId,
            providerUserId: ngoUserId.toString(),
            serverNow: futureCompletionNow,
        });
        await submitCompletionUseCase.execute(
            activity1.issueId,
            ngoUserId.toString(),
            [
                {
                    key: "issues/proof-1.jpg",
                    originalName: "proof-1.jpg",
                    mimeType: "image/jpeg",
                    size: 1200,
                    url: "https://example.com/proof-1.jpg",
                },
            ],
            { description: "All cleanup tasks completed.", serverNow: futureCompletionNow }
        );
        const resolvedIssue = await reviewCompletionUseCase.execute({
            issueId: activity1.issueId,
            adminUserId: adminId.toString(),
            decision: "APPROVE",
        });
        assert.equal(resolvedIssue.status, IssueStatus.RESOLVED);

        await assert.rejects(
            () =>
                registerUseCase.execute({
                    issueId: activity1.issueId,
                    userId: volunteer3Id.toString(),
                    phoneNumber: "9876543212",
                }),
            (err: unknown) =>
                err instanceof ApiError &&
                err.statusCode === HttpStatusCode.BAD_REQUEST &&
                err.message === "Community activity registration is currently closed"
        );

        const resolvedStatusExisting = await getStatusUseCase.execute(
            activity1.issueId,
            volunteer2Id.toString()
        );
        assert.equal(resolvedStatusExisting.isRegistered, true, "Existing participant must remain registered in RESOLVED");
        assert(resolvedStatusExisting.registeredAt, "registeredAt must remain preserved in RESOLVED");
        assert.equal(resolvedStatusExisting.currentParticipants, 2);
        assert.equal(resolvedStatusExisting.isRegistrationOpen, false);

        const persistedDbCount = await CommunityActivityRegistrationModel.countDocuments({
            issueId: new Types.ObjectId(activity1.issueId),
        });
        assert.equal(persistedDbCount, 2, "DB registration records must not be lost after PLANNED/RESOLVED");
        console.log("  ✓ RESOLVED rejected new registrations and preserved historical participant records");

        // =========================================================================
        // TEST 6: NGO_OWN_FUNDING lifecycle: PERMISSION_PENDING -> PLANNED opens registration;
        //         duplicate prevented; WORK_STARTED closes registration; RESOLVED rejects while preserving records
        // =========================================================================
        console.log("\n[Test 6] NGO_OWN_FUNDING: PERMISSION_PENDING rejected -> PLANNED opens -> WORK_STARTED & RESOLVED close while preserving records");
        const ngoOwnActivity = await createOpenCommunityActivity({
            capacity: 2,
            requiresCommunityChat: true,
            fundingType: ProposalFundingType.NGO_OWN_FUNDING,
            approvePermission: false,
        });

        // 6a. Before NOC approval (PERMISSION_PENDING), registration must fail
        await assert.rejects(
            () =>
                registerUseCase.execute({
                    issueId: ngoOwnActivity.issueId,
                    userId: volunteer1Id.toString(),
                    phoneNumber: "9876543210",
                }),
            (err: unknown) =>
                err instanceof ApiError &&
                err.statusCode === HttpStatusCode.BAD_REQUEST &&
                err.message === "Community activity registration is currently closed"
        );

        // 6b. NOC submission + Admin APPROVAL transitions PERMISSION_PENDING -> PLANNED and opens registration
        await submitPermissionUseCase.execute({
            issueId: ngoOwnActivity.issueId,
            providerUserId: ngoUserId.toString(),
            authorityName: "City Municipal Authority",
            referenceNumber: `NOC-NGO-${Date.now()}`,
            document: {
                key: "noc/ngo-permit.pdf",
                originalName: "ngo-permit.pdf",
                mimeType: "application/pdf",
                size: 2048,
                url: "https://example.com/ngo-permit.pdf",
            },
        });
        await reviewPermissionUseCase.execute({
            issueId: ngoOwnActivity.issueId,
            adminUserId: adminId.toString(),
            decision: "APPROVE",
        });

        const ngoOwnIssueAfterApproval = await IssueModel.findById(ngoOwnActivity.issueId);
        assert.equal(ngoOwnIssueAfterApproval?.status, IssueStatus.PLANNED);
        assert(ngoOwnIssueAfterApproval?.executionDetails?.plannedAt, "plannedAt must be initialized on NOC approval");

        const ngoStatusBeforeReg = await getStatusUseCase.execute(
            ngoOwnActivity.issueId,
            volunteer1Id.toString()
        );
        assert.equal(ngoStatusBeforeReg.isRegistrationOpen, true);
        assert.equal(ngoStatusBeforeReg.remainingSlots, 2);

        // 6c. Eligible citizen registers during PLANNED; duplicate prevented
        const ngoReg1 = await registerUseCase.execute({
            issueId: ngoOwnActivity.issueId,
            userId: volunteer1Id.toString(),
            phoneNumber: "9876543210",
        });
        assert.equal(ngoReg1.isRegistered, true);
        assert.equal(ngoReg1.currentParticipants, 1);
        assert.equal(ngoReg1.remainingSlots, 1);
        assert.equal(ngoReg1.isRegistrationOpen, true);
        assert.equal(ngoReg1.requiresCommunityChat, true);

        await assert.rejects(
            () =>
                registerUseCase.execute({
                    issueId: ngoOwnActivity.issueId,
                    userId: volunteer1Id.toString(),
                    phoneNumber: "9876543210",
                }),
            (err: unknown) => err instanceof ApiError && err.statusCode === HttpStatusCode.CONFLICT
        );

        // 6d. NGO sets expected start date in PLANNED; registration stays open until WORK_STARTED
        const ngoTodayStr = formatUtcDateOnly(getTodayUtcMidnight());
        await submitExpectedStartDateUseCase.execute(
            ngoOwnActivity.issueId,
            ngoUserId.toString(),
            ngoTodayStr
        );
        const ngoStatusAfterSchedule = await getStatusUseCase.execute(
            ngoOwnActivity.issueId,
            volunteer2Id.toString()
        );
        assert.equal(ngoStatusAfterSchedule.isRegistrationOpen, true);

        // 6e. Transition to WORK_STARTED closes registration immediately while preserving records
        const ngoWorkTime = new Date(Date.now() + 36 * 60 * 60 * 1000);
        await startWorkUseCase.execute({
            issueId: ngoOwnActivity.issueId,
            providerUserId: ngoUserId.toString(),
            serverNow: ngoWorkTime,
        });

        await assert.rejects(
            () =>
                registerUseCase.execute({
                    issueId: ngoOwnActivity.issueId,
                    userId: volunteer2Id.toString(),
                    phoneNumber: "9876543211",
                }),
            (err: unknown) =>
                err instanceof ApiError &&
                err.statusCode === HttpStatusCode.BAD_REQUEST &&
                err.message === "Community activity registration is currently closed"
        );

        const ngoStatusAtWorkStarted = await getStatusUseCase.execute(
            ngoOwnActivity.issueId,
            volunteer1Id.toString()
        );
        assert.equal(ngoStatusAtWorkStarted.isRegistered, true);
        assert.equal(ngoStatusAtWorkStarted.isRegistrationOpen, false);
        assert.equal(ngoStatusAtWorkStarted.currentParticipants, 1);

        // 6f. Complete & RESOLVE -> registration stays closed & participant records remain intact
        await submitCompletionUseCase.execute(
            ngoOwnActivity.issueId,
            ngoUserId.toString(),
            [
                {
                    key: "issues/ngo-proof-1.jpg",
                    originalName: "ngo-proof-1.jpg",
                    mimeType: "image/jpeg",
                    size: 1200,
                    url: "https://example.com/ngo-proof-1.jpg",
                },
            ],
            { description: "NGO cleanup completed.", serverNow: ngoWorkTime }
        );
        const ngoResolved = await reviewCompletionUseCase.execute({
            issueId: ngoOwnActivity.issueId,
            adminUserId: adminId.toString(),
            decision: "APPROVE",
        });
        assert.equal(ngoResolved.status, IssueStatus.RESOLVED);

        await assert.rejects(
            () =>
                registerUseCase.execute({
                    issueId: ngoOwnActivity.issueId,
                    userId: volunteer2Id.toString(),
                    phoneNumber: "9876543211",
                }),
            (err: unknown) =>
                err instanceof ApiError &&
                err.statusCode === HttpStatusCode.BAD_REQUEST &&
                err.message === "Community activity registration is currently closed"
        );

        const ngoStatusAtResolved = await getStatusUseCase.execute(
            ngoOwnActivity.issueId,
            volunteer1Id.toString()
        );
        assert.equal(ngoStatusAtResolved.isRegistered, true);
        assert(ngoStatusAtResolved.registeredAt);
        assert.equal(ngoStatusAtResolved.isRegistrationOpen, false);
        assert.equal(ngoStatusAtResolved.currentParticipants, 1);

        const ngoDbRegs = await CommunityActivityRegistrationModel.countDocuments({
            issueId: new Types.ObjectId(ngoOwnActivity.issueId),
        });
        assert.equal(ngoDbRegs, 1, "Participant record must remain intact after WORK_STARTED and RESOLVED");

        // 6g. Unapproved NGO_OWN_FUNDING PLANNED activity (no APPROVED permissionReview) must NOT open registration
        const unapprovedNgoIssueId = new Types.ObjectId();
        const unapprovedNgoPropId = new Types.ObjectId();
        await ProposalModel.create({
            _id: unapprovedNgoPropId,
            issueId: unapprovedNgoIssueId,
            providerId: ngoUserId,
            providerType: ProviderType.NGO,
            status: ProposalStatus.SELECTED,
            fundingType: ProposalFundingType.NGO_OWN_FUNDING,
            issueSnapshot: { title: "Unapproved PLANNED NGO", description: "Test" },
            estimatedTeamSize: 4,
            estimatedDurationHours: 4,
            budgetItems: [],
            totalBudgetPaise: 0,
            executionRoadmap: [
                { heading: "Work", description: "Work", startTime: "09:00", endTime: "12:00", order: 0 },
            ],
            ngoDetails: {
                requiresFunding: false,
                participationMode: NgoParticipationMode.OPEN_COMMUNITY,
                expectedParticipants: 5,
                requiresCommunityChat: false,
            },
            submittedAt: new Date(),
        });
        createdProposalIds.push(unapprovedNgoPropId);
        await IssueModel.create({
            _id: unapprovedNgoIssueId,
            createdBy: reporterId,
            title: "Unapproved PLANNED NGO",
            description: "Bypassed NOC guard test",
            category: categoryDoc._id,
            visibility: IssueVisibility.PUBLIC,
            location: { address: "Park 9", coordinates: { latitude: 12.97, longitude: 77.59 } },
            status: IssueStatus.PLANNED,
            isCommunityIssue: true,
            selectedProposalId: unapprovedNgoPropId,
            fundingSnapshot: {
                fundingType: ProposalFundingType.NGO_OWN_FUNDING,
                providerBudgetPaise: 0,
                platformFeeRatePercent: 5,
                platformFeePaise: 0,
                fundingTargetPaise: 0,
                amountRaisedPaise: 0,
                selectedProposalId: unapprovedNgoPropId,
                selectedAt: new Date(),
            },
        });
        createdIssueIds.push(unapprovedNgoIssueId);
        await assert.rejects(
            () =>
                registerUseCase.execute({
                    issueId: unapprovedNgoIssueId.toString(),
                    userId: volunteer1Id.toString(),
                    phoneNumber: "9876543210",
                }),
            (err: unknown) => err instanceof ApiError && err.statusCode === HttpStatusCode.BAD_REQUEST
        );
        console.log("  ✓ NGO_OWN_FUNDING full registration lifecycle & NOC guard verified");

        // =========================================================================
        // TEST 7: Non-community, pre-selection (REPORTED/VERIFIED/REJECTED), and legacy ONGOING/COMPLETED rejected
        // =========================================================================
        console.log("\n[Test 7] Non-community, pre-selection, and legacy post-PLANNED statuses rejected");
        const nonCommunityIssue = await IssueModel.create({
            createdBy: reporterId,
            title: "Private Repair Work",
            description: "Internal non-community work.",
            category: categoryDoc._id,
            visibility: IssueVisibility.PUBLIC,
            location: { address: "Side Street 2", coordinates: { latitude: 12.9716, longitude: 77.5946 } },
            status: IssueStatus.VERIFIED,
            isCommunityIssue: false,
        });
        createdIssueIds.push(nonCommunityIssue._id);

        await assert.rejects(
            () =>
                registerUseCase.execute({
                    issueId: nonCommunityIssue._id.toString(),
                    userId: volunteer2Id.toString(),
                    phoneNumber: "9876543211",
                }),
            (err: unknown) => err instanceof ApiError && err.statusCode === HttpStatusCode.BAD_REQUEST
        );

        const noProposalIssue = await IssueModel.create({
            createdBy: reporterId,
            title: "Pending Selection Activity",
            description: "No proposal selected yet.",
            category: categoryDoc._id,
            visibility: IssueVisibility.PUBLIC,
            location: { address: "Side Street 3", coordinates: { latitude: 12.9716, longitude: 77.5946 } },
            status: IssueStatus.VERIFIED,
            isCommunityIssue: true,
        });
        createdIssueIds.push(noProposalIssue._id);

        await assert.rejects(
            () =>
                registerUseCase.execute({
                    issueId: noProposalIssue._id.toString(),
                    userId: volunteer2Id.toString(),
                    phoneNumber: "9876543211",
                }),
            (err: unknown) => err instanceof ApiError && err.statusCode === HttpStatusCode.BAD_REQUEST
        );

        for (const legacyClosedStatus of [IssueStatus.ONGOING, IssueStatus.COMPLETED, IssueStatus.REJECTED]) {
            await IssueModel.findByIdAndUpdate(activity2.issueId, { $set: { status: legacyClosedStatus } });
            await assert.rejects(
                () =>
                    registerUseCase.execute({
                        issueId: activity2.issueId,
                        userId: volunteer3Id.toString(),
                        phoneNumber: "9876543212",
                    }),
                (err: unknown) =>
                    err instanceof ApiError &&
                    err.statusCode === HttpStatusCode.BAD_REQUEST &&
                    err.message === "Community activity registration is currently closed"
            );
        }
        console.log("  ✓ Non-community, unapproved, and legacy ONGOING/COMPLETED/REJECTED rejected");

        // =========================================================================
        // TEST 8: Capacity enforcement during FUNDRAISING
        // =========================================================================
        console.log("\n[Test 8] Capacity enforcement during FUNDRAISING: exact limit fills and rejects overflow");
        const smallCapacityActivity = await createOpenCommunityActivity({
            capacity: 2,
            requiresCommunityChat: false,
        });

        const v1Reg = await registerUseCase.execute({
            issueId: smallCapacityActivity.issueId,
            userId: volunteer1Id.toString(),
            phoneNumber: "9876543210",
        });
        assert.equal(v1Reg.currentParticipants, 1);
        assert.equal(v1Reg.remainingSlots, 1);

        const v2Reg = await registerUseCase.execute({
            issueId: smallCapacityActivity.issueId,
            userId: volunteer2Id.toString(),
            phoneNumber: "9876543211",
        });
        assert.equal(v2Reg.currentParticipants, 2);
        assert.equal(v2Reg.remainingSlots, 0);
        assert.equal(v2Reg.isRegistrationOpen, false);

        await assert.rejects(
            () =>
                registerUseCase.execute({
                    issueId: smallCapacityActivity.issueId,
                    userId: volunteer3Id.toString(),
                    phoneNumber: "9876543212",
                }),
            (err: unknown) =>
                err instanceof ApiError &&
                err.statusCode === HttpStatusCode.BAD_REQUEST &&
                /capacity/i.test(err.message)
        );
        console.log("  ✓ Exact capacity limit filled and 3rd registration rejected with capacity error");

        // =========================================================================
        // TEST 9: Concurrency protection during FUNDRAISING
        // =========================================================================
        console.log("\n[Test 9] Concurrency: 10 simultaneous registrations for 3 available slots in FUNDRAISING");
        const concurrentActivity = await createOpenCommunityActivity({
            capacity: 3,
            requiresCommunityChat: true,
        });

        const concurrentVolunteers: Types.ObjectId[] = [];
        for (let i = 0; i < 10; i++) {
            const volId = new Types.ObjectId();
            await UserModel.create({
                _id: volId,
                fullName: `Concurrent Volunteer ${i}`,
                email: `concur_${i}_${Date.now()}@test.org`,
                password: "hashedpassword123",
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
                activeMode: "USER",
                isVerified: true,
                roles: [Role.USER],
            });
            createdUserIds.push(volId);
            concurrentVolunteers.push(volId);
        }

        const results = await Promise.allSettled(
            concurrentVolunteers.map((volId, idx) =>
                registerUseCase.execute({
                    issueId: concurrentActivity.issueId,
                    userId: volId.toString(),
                    phoneNumber: `98765432${idx.toString().padStart(2, "0")}`,
                })
            )
        );

        const succeeded = results.filter((r) => r.status === "fulfilled");
        const failed = results.filter((r) => r.status === "rejected");
        assert.equal(succeeded.length, 3, "Exactly 3 registrations must succeed for capacity of 3");
        assert.equal(failed.length, 7, "Exactly 7 registrations must be rejected");

        const dbIssueConcurrent = await IssueModel.findById(concurrentActivity.issueId);
        assert.equal(dbIssueConcurrent?.communityParticipantCount, 3);
        const actualRegistrationsInDb = await CommunityActivityRegistrationModel.countDocuments({
            issueId: new Types.ObjectId(concurrentActivity.issueId),
        });
        assert.equal(actualRegistrationsInDb, 3);
        console.log("  ✓ Concurrency test passed: atomic reservation strictly protected capacity limit");

        // =========================================================================
        // TEST 10: Transaction atomicity rollback on failure
        // =========================================================================
        console.log("\n[Test 10] Transaction atomicity: failure rolls back participant count");
        const countBefore = dbIssueConcurrent?.communityParticipantCount;
        await assert.rejects(
            () =>
                registrationRepo.registerParticipantAtomic(
                    concurrentActivity.issueId,
                    new Types.ObjectId().toString(),
                    "9876543210",
                    new Date()
                )
        );
        const dbIssueAfterFailed = await IssueModel.findById(concurrentActivity.issueId);
        assert.equal(dbIssueAfterFailed?.communityParticipantCount, countBefore);

        // Blocked / admin direct use case checks
        await assert.rejects(
            () =>
                registerUseCase.execute({
                    issueId: concurrentActivity.issueId,
                    userId: blockedUserId.toString(),
                    phoneNumber: "9876543210",
                }),
            (err: unknown) => err instanceof ApiError && err.statusCode === HttpStatusCode.FORBIDDEN
        );
        await assert.rejects(
            () =>
                registerUseCase.execute({
                    issueId: concurrentActivity.issueId,
                    userId: adminId.toString(),
                    phoneNumber: "9876543210",
                }),
            (err: unknown) => err instanceof ApiError && err.statusCode === HttpStatusCode.FORBIDDEN
        );
        console.log("  ✓ Transaction rollback and authoritative user eligibility verified");

        // =========================================================================
        // TEST 11: HTTP API route authorization, private ownership rules & lifecycle enforcement
        // =========================================================================
        console.log("\n[Test 11] HTTP API route authorization, private ownership rules, and lifecycle enforcement");
        const privateActivity = await createOpenCommunityActivity({
            capacity: 4,
            requiresCommunityChat: true,
            visibility: IssueVisibility.PRIVATE,
        });
        await PrivateIssueMemberModel.create({
            issueId: new Types.ObjectId(privateActivity.issueId),
            userId: volunteer4Id,
            addedBy: reporterId,
        });

        // Outsider user blocked on private community activity (403)
        const outsiderRes = await fetch(
            `${baseUrl}/api/v1/issues/${privateActivity.issueId}/community-activity/register`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Cookie: makeAuthCookie(volunteer5Id.toString(), [Role.USER]),
                },
                body: JSON.stringify({ phoneNumber: "9876543299" }),
            }
        );
        assert.equal(outsiderRes.status, 403, "Private activity must reject non-member registration via HTTP");

        // Admin blocked by citizen role middleware (403)
        const adminRes = await fetch(
            `${baseUrl}/api/v1/issues/${privateActivity.issueId}/community-activity/register`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Cookie: makeAuthCookie(adminId.toString(), [Role.ADMIN]),
                },
                body: JSON.stringify({ phoneNumber: "9876543299" }),
            }
        );
        assert.equal(adminRes.status, 403, "Admin must be forbidden from citizen activity registration");

        // Provider in SERVICE_PROVIDER mode blocked (403)
        const providerModeRes = await fetch(
            `${baseUrl}/api/v1/issues/${privateActivity.issueId}/community-activity/register`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Cookie: makeAuthCookie(
                        ngoUserId.toString(),
                        [Role.USER, Role.SERVICE_PROVIDER],
                        "SERVICE_PROVIDER"
                    ),
                },
                body: JSON.stringify({ phoneNumber: "9876543299" }),
            }
        );
        assert.equal(providerModeRes.status, 403, "SERVICE_PROVIDER mode must be blocked from citizen activity registration");

        // Added private member registers successfully during FUNDRAISING (201)
        const memberRes = await fetch(
            `${baseUrl}/api/v1/issues/${privateActivity.issueId}/community-activity/register`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Cookie: makeAuthCookie(volunteer4Id.toString(), [Role.USER]),
                },
                body: JSON.stringify({ phoneNumber: "9876543214" }),
            }
        );
        assert.equal(memberRes.status, 201, "Added private issue member must be able to register during FUNDRAISING");
        const memberBody = (await memberRes.json()) as {
            success: boolean;
            registration: { isRegistered: boolean; isRegistrationOpen: boolean; currentParticipants: number };
        };
        assert.equal(memberBody.registration.isRegistered, true);
        assert.equal(memberBody.registration.isRegistrationOpen, true);
        assert.equal(memberBody.registration.currentParticipants, 1);

        // Transition private activity to PLANNED -> HTTP registration rejected (400) & status preserves isRegistered: true
        await IssueModel.findByIdAndUpdate(privateActivity.issueId, {
            $set: { status: IssueStatus.PLANNED },
        });
        const reporterAfterPlannedRes = await fetch(
            `${baseUrl}/api/v1/issues/${privateActivity.issueId}/community-activity/register`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Cookie: makeAuthCookie(reporterId.toString(), [Role.USER]),
                },
                body: JSON.stringify({ phoneNumber: "9876543215" }),
            }
        );
        assert.equal(reporterAfterPlannedRes.status, 400);
        const closedErrBody = (await reporterAfterPlannedRes.json()) as { message: string };
        assert.equal(closedErrBody.message, "Community activity registration is currently closed");

        const memberStatusRes = await fetch(
            `${baseUrl}/api/v1/issues/${privateActivity.issueId}/community-activity/status`,
            {
                headers: {
                    Cookie: makeAuthCookie(volunteer4Id.toString(), [Role.USER]),
                },
            }
        );
        assert.equal(memberStatusRes.status, 200);
        const memberStatusBody = (await memberStatusRes.json()) as {
            status: { isRegistered: boolean; isRegistrationOpen: boolean; currentParticipants: number };
        };
        assert.equal(memberStatusBody.status.isRegistered, true);
        assert.equal(memberStatusBody.status.isRegistrationOpen, false);
        assert.equal(memberStatusBody.status.currentParticipants, 1);
        console.log("  ✓ HTTP route checks passed for private ownership, RBAC, and lifecycle closure");

        console.log("\n=======================================================");
        console.log(">>> ALL REGISTRATION & LIFECYCLE TESTS PASSED! <<<");
        console.log("=======================================================\n");
    } finally {
        console.log("Cleaning up test database records...");
        await new Promise<void>((resolve) => httpServer.close(() => resolve()));
        if (createdRegistrationIds.length > 0) {
            await CommunityActivityRegistrationModel.deleteMany({ _id: { $in: createdRegistrationIds } });
        }
        if (createdIssueIds.length > 0) {
            await Promise.all([
                CommunityActivityRegistrationModel.deleteMany({ issueId: { $in: createdIssueIds } }),
                PrivateIssueMemberModel.deleteMany({ issueId: { $in: createdIssueIds } }),
                ProviderWalletTransactionModel.deleteMany({ issueId: { $in: createdIssueIds } }),
                NotificationModel.deleteMany({ issueId: { $in: createdIssueIds } }),
                NotificationOutboxModel.deleteMany({ issueId: { $in: createdIssueIds } }),
            ]);
            await IssueModel.deleteMany({ _id: { $in: createdIssueIds } });
        }
        if (createdProposalIds.length > 0) {
            await ProposalModel.deleteMany({ _id: { $in: createdProposalIds } });
        }
        if (createdCategoryIds.length > 0) {
            await CategoryModel.deleteMany({ _id: { $in: createdCategoryIds } });
        }
        if (createdUserIds.length > 0) {
            await ProviderWalletModel.deleteMany({ providerUserId: { $in: createdUserIds } });
            await UserModel.deleteMany({ _id: { $in: createdUserIds } });
        }
        await mongoose.disconnect();
        console.log("Disconnected from MongoDB.");
    }
}

runRegistrationTests().catch((err) => {
    console.error("Registration tests failed:", err);
    process.exit(1);
});
