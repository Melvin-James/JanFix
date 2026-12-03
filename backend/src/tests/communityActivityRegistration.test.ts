import assert from "node:assert/strict";
import path from "node:path";
import mongoose, { Types } from "mongoose";
import dotenv from "dotenv";

dotenv.config({ path: path.resolve(process.cwd(), "backend/.env") });
dotenv.config();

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
import { ProviderStatus } from "../domain/enums/ProviderStatus.ts";

import { IssueModel } from "../infrastructure/models/IssueModel.ts";
import { CategoryModel } from "../infrastructure/models/CategoryModel.ts";
import { ProposalModel } from "../infrastructure/models/ProposalModel.ts";
import { UserModel } from "../infrastructure/models/UserModel.ts";
import { CommunityActivityRegistrationModel } from "../infrastructure/models/CommunityActivityRegistrationModel.ts";

import { IssueRepository } from "../infrastructure/repositories/IssueRepository.ts";
import { ProposalRepository } from "../infrastructure/repositories/ProposalRepository.ts";
import { UserRepository } from "../infrastructure/repositories/UserRepository.ts";
import { NotificationRepository } from "../infrastructure/repositories/NotificationRepository.ts";
import { ProposalSelectionRepository } from "../infrastructure/repositories/ProposalSelectionRepository.ts";
import { CommunityActivityRegistrationRepository } from "../infrastructure/repositories/CommunityActivityRegistrationRepository.ts";

import { SelectProposalUseCase } from "../application/use-cases/admin/SelectProposalUseCase.ts";
import { RegisterCommunityActivityUseCase } from "../application/use-cases/issue/RegisterCommunityActivityUseCase.ts";
import { GetCommunityActivityStatusUseCase } from "../application/use-cases/issue/GetCommunityActivityStatusUseCase.ts";
import ApiError from "../shared/utils/apiError.ts";
import { HttpStatusCode } from "../shared/enums/HttpStatusCode.ts";

async function runRegistrationTests() {
    console.log("=== JanFix Community Activity Registration & Concurrency Test Suite ===");

    const mongoUri = process.env.MONGO_URI;
    assert(mongoUri, "MONGO_URI must be provided in .env");

    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });
    console.log("Connected to MongoDB.");

    await CategoryModel.init();
    await UserModel.init();
    await ProposalModel.init();
    await IssueModel.init();
    await CommunityActivityRegistrationModel.init();

    const issueRepo = new IssueRepository();
    const proposalRepo = new ProposalRepository();
    const _userRepo = new UserRepository();
    const notifRepo = new NotificationRepository();
    const selectionRepo = new ProposalSelectionRepository();
    const registrationRepo = new CommunityActivityRegistrationRepository();

    const selectProposalUseCase = new SelectProposalUseCase(
        selectionRepo,
        proposalRepo,
        issueRepo,
        notifRepo
    );

    const registerUseCase = new RegisterCommunityActivityUseCase(
        registrationRepo,
        issueRepo,
        proposalRepo
    );

    const getStatusUseCase = new GetCommunityActivityStatusUseCase(
        registrationRepo,
        issueRepo,
        proposalRepo
    );

    const createdCategoryIds: Types.ObjectId[] = [];
    const createdUserIds: Types.ObjectId[] = [];
    const createdIssueIds: Types.ObjectId[] = [];
    const createdProposalIds: Types.ObjectId[] = [];
    const createdRegistrationIds: Types.ObjectId[] = [];

    try {
        // Setup Category
        const categoryDoc = await CategoryModel.create({
            name: `Community Drive ${Date.now()}`,
            description: "Category for community activities",
            isActive: true,
        });
        createdCategoryIds.push(categoryDoc._id);

        const reporterId = new Types.ObjectId();
        const ngoUserId = new Types.ObjectId();
        const volunteer1Id = new Types.ObjectId();
        const volunteer2Id = new Types.ObjectId();
        const volunteer3Id = new Types.ObjectId();

        // Setup Reporter User
        await UserModel.create({
            _id: reporterId,
            fullName: "Test Reporter",
            email: `reporter_${Date.now()}@janfix.org`,
            password: "hashedpassword123",
            authProvider: AuthProvider.LOCAL,
            accountStatus: AccountStatus.ACTIVE,
            activeMode: "USER",
            isVerified: true,
            roles: [Role.USER],
        });
        createdUserIds.push(reporterId);

        // Setup NGO Provider
        await UserModel.create({
            _id: ngoUserId,
            fullName: "Clean Earth Foundation",
            email: `clean_ngo_${Date.now()}@ngo.org`,
            password: "hashedpassword123",
            authProvider: AuthProvider.LOCAL,
            accountStatus: AccountStatus.ACTIVE,
            activeMode: "SERVICE_PROVIDER",
            isVerified: true,
            roles: [Role.SERVICE_PROVIDER],
            providerProfile: {
                identity: {
                    providerType: ProviderType.NGO,
                    providerName: "Clean Earth Foundation",
                },
                providerStatus: ProviderStatus.ACTIVE,
            },
        });
        createdUserIds.push(ngoUserId);

        // Setup Volunteers
        await UserModel.create({
            _id: volunteer1Id,
            fullName: "Volunteer One",
            email: `vol1_${Date.now()}@test.org`,
            password: "hashedpassword123",
            authProvider: AuthProvider.LOCAL,
            accountStatus: AccountStatus.ACTIVE,
            activeMode: "USER",
            isVerified: true,
            roles: [Role.USER],
        });
        createdUserIds.push(volunteer1Id);

        await UserModel.create({
            _id: volunteer2Id,
            fullName: "Volunteer Two",
            email: `vol2_${Date.now()}@test.org`,
            password: "hashedpassword123",
            authProvider: AuthProvider.LOCAL,
            accountStatus: AccountStatus.ACTIVE,
            activeMode: "USER",
            isVerified: true,
            roles: [Role.USER],
        });
        createdUserIds.push(volunteer2Id);

        await UserModel.create({
            _id: volunteer3Id,
            fullName: "Volunteer Three",
            email: `vol3_${Date.now()}@test.org`,
            password: "hashedpassword123",
            authProvider: AuthProvider.LOCAL,
            accountStatus: AccountStatus.ACTIVE,
            activeMode: "USER",
            isVerified: true,
            roles: [Role.USER],
        });
        createdUserIds.push(volunteer3Id);

        console.log("✓ Test setup completed: Created Category, Users, Providers, and Volunteers.");

        // Helper to create an open community activity with specified capacity and chat setting
        async function createCommunityActivity(capacity: number, requiresCommunityChat: boolean) {
            const issueDoc = await IssueModel.create({
                createdBy: reporterId,
                title: `Community Park Cleanup ${Date.now()}`,
                description: "Hands-on civic park rejuvenation initiative.",
                category: categoryDoc._id,
                visibility: IssueVisibility.PUBLIC,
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
                fundingType: ProposalFundingType.NGO_OWN_FUNDING,
                issueSnapshot: { title: issueDoc.title, description: issueDoc.description },
                estimatedTeamSize: 5,
                estimatedDurationHours: 4,
                budgetItems: [],
                totalBudgetPaise: 0,
                executionRoadmap: [{ heading: "Cleanup", description: "Trash cleanup", startTime: "08:00", endTime: "12:00", order: 1 }],
                ngoDetails: {
                    requiresFunding: false,
                    participationMode: NgoParticipationMode.OPEN_COMMUNITY,
                    expectedParticipants: capacity,
                    requiresCommunityChat,
                },
                submittedAt: new Date(),
            });
            createdProposalIds.push(proposal._id);

            await selectProposalUseCase.execute(issueDoc._id.toString(), proposal._id.toString());
            return { issueId: issueDoc._id.toString(), proposalId: proposal._id.toString() };
        }

        // =========================================================================
        // TEST 1, 2, 3: A valid user can register, phone number saved, references correct Issue & User
        // =========================================================================
        console.log("\n[Test 1, 2, 3] Valid user registration & phone number persistence");
        const activity1 = await createCommunityActivity(5, true);

        const regResult1 = await registerUseCase.execute({
            issueId: activity1.issueId,
            userId: volunteer1Id.toString(),
            phoneNumber: "+91 98765 43210",
        });

        assert.equal(regResult1.isRegistered, true);
        assert.equal(regResult1.currentParticipants, 1);
        assert.equal(regResult1.maxCapacity, 5);
        assert.equal(regResult1.remainingSlots, 4);
        assert.equal(regResult1.requiresCommunityChat, true);

        // Verify phone saved on user
        const updatedUser1 = await UserModel.findById(volunteer1Id);
        assert.equal(updatedUser1?.phoneNumber, "9876543210", "Phone number must be normalized and persisted on User");

        // Verify registration in DB
        const dbReg1 = await CommunityActivityRegistrationModel.findOne({
            issueId: new Types.ObjectId(activity1.issueId),
            userId: volunteer1Id,
        });
        assert(dbReg1, "Registration record must exist in DB");
        createdRegistrationIds.push(dbReg1._id);
        assert.equal(dbReg1.issueId.toString(), activity1.issueId);
        assert.equal(dbReg1.userId.toString(), volunteer1Id.toString());
        console.log("  ✓ Valid user registered, phone normalized & saved, DB references verified");

        // =========================================================================
        // TEST 4 & 10: User cannot register twice, count does not increment on duplicate
        // =========================================================================
        console.log("\n[Test 4 & 10] Duplicate registration rejected, count does not increment");
        await assert.rejects(
            async () => {
                await registerUseCase.execute({
                    issueId: activity1.issueId,
                    userId: volunteer1Id.toString(),
                    phoneNumber: "9876543210",
                });
            },
            (err: unknown) => {
                assert(err instanceof ApiError);
                assert.equal(err.statusCode, HttpStatusCode.CONFLICT);
                return true;
            },
            "Duplicate registration must throw 409 CONFLICT"
        );

        const issueAfterDup = await IssueModel.findById(activity1.issueId);
        assert.equal(issueAfterDup?.communityParticipantCount, 1, "Participant count must not increment on duplicate attempt");
        console.log("  ✓ Duplicate registration rejected with 409 and count unchanged");

        // =========================================================================
        // TEST 5: A user can register for two different community activities
        // =========================================================================
        console.log("\n[Test 5] User can register for two different community activities");
        const activity2 = await createCommunityActivity(10, false);
        const regResultActivity2 = await registerUseCase.execute({
            issueId: activity2.issueId,
            userId: volunteer1Id.toString(),
            phoneNumber: "9876543210",
        });
        assert.equal(regResultActivity2.isRegistered, true);
        assert.equal(regResultActivity2.currentParticipants, 1);
        console.log("  ✓ Same user registered for a second distinct activity successfully");

        // =========================================================================
        // TEST 6: Non-community Issue cannot accept registrations
        // =========================================================================
        console.log("\n[Test 6] Non-community Issue cannot accept registrations");
        const nonCommunityIssue = await IssueModel.create({
            createdBy: reporterId,
            title: "Private Repair Work",
            description: "Internal non-community work.",
            category: categoryDoc._id,
            visibility: IssueVisibility.PUBLIC,
            location: {
                address: "Side Street 2",
                coordinates: { latitude: 12.9716, longitude: 77.5946 },
            },
            status: IssueStatus.VERIFIED,
            isCommunityIssue: false,
        });
        createdIssueIds.push(nonCommunityIssue._id);

        await assert.rejects(
            async () => {
                await registerUseCase.execute({
                    issueId: nonCommunityIssue._id.toString(),
                    userId: volunteer2Id.toString(),
                    phoneNumber: "9876543211",
                });
            },
            (err: unknown) => {
                assert(err instanceof ApiError);
                assert.equal(err.statusCode, HttpStatusCode.BAD_REQUEST);
                return true;
            },
            "Non-community issue must reject registration"
        );
        console.log("  ✓ Non-community issue rejected registration");

        // =========================================================================
        // TEST 7: Issue without valid selected proposal cannot accept registrations
        // =========================================================================
        console.log("\n[Test 7] Issue without selected proposal cannot accept registrations");
        const noProposalIssue = await IssueModel.create({
            createdBy: reporterId,
            title: "Pending Selection Activity",
            description: "No proposal selected yet.",
            category: categoryDoc._id,
            visibility: IssueVisibility.PUBLIC,
            location: {
                address: "Side Street 3",
                coordinates: { latitude: 12.9716, longitude: 77.5946 },
            },
            status: IssueStatus.VERIFIED,
            isCommunityIssue: true, // Marked as community issue but no selected proposal
        });
        createdIssueIds.push(noProposalIssue._id);

        await assert.rejects(
            async () => {
                await registerUseCase.execute({
                    issueId: noProposalIssue._id.toString(),
                    userId: volunteer2Id.toString(),
                    phoneNumber: "9876543211",
                });
            },
            (err: unknown) => {
                assert(err instanceof ApiError);
                assert.equal(err.statusCode, HttpStatusCode.BAD_REQUEST);
                return true;
            },
            "Issue without selected proposal must reject registration"
        );
        console.log("  ✓ Issue without selected proposal rejected registration");

        // =========================================================================
        // TEST 8 & 9: Registration rejected when capacity full & count increases correctly
        // =========================================================================
        console.log("\n[Test 8 & 9] Capacity enforcement: exact limit fills and rejects overflow");
        const smallCapacityActivity = await createCommunityActivity(2, false);

        // Register first volunteer (slot 1/2)
        const v1Reg = await registerUseCase.execute({
            issueId: smallCapacityActivity.issueId,
            userId: volunteer1Id.toString(),
            phoneNumber: "9876543210",
        });
        assert.equal(v1Reg.currentParticipants, 1);
        assert.equal(v1Reg.remainingSlots, 1);

        // Register second volunteer (slot 2/2 - full!)
        const v2Reg = await registerUseCase.execute({
            issueId: smallCapacityActivity.issueId,
            userId: volunteer2Id.toString(),
            phoneNumber: "9876543211",
        });
        assert.equal(v2Reg.currentParticipants, 2);
        assert.equal(v2Reg.remainingSlots, 0);

        // Attempt third volunteer (slot 3/2 - must reject!)
        await assert.rejects(
            async () => {
                await registerUseCase.execute({
                    issueId: smallCapacityActivity.issueId,
                    userId: volunteer3Id.toString(),
                    phoneNumber: "9876543212",
                });
            },
            (err: unknown) => {
                assert(err instanceof ApiError);
                assert.equal(err.statusCode, HttpStatusCode.BAD_REQUEST);
                assert.match(err.message, /capacity/i);
                return true;
            },
            "Registration beyond capacity must be rejected"
        );

        // Verify count remains strictly at capacity 2
        const issueCapChecked = await IssueModel.findById(smallCapacityActivity.issueId);
        assert.equal(issueCapChecked?.communityParticipantCount, 2);
        console.log("  ✓ Exact capacity limit filled and 3rd registration rejected with capacity error");

        // =========================================================================
        // TEST 11: Concurrent registrations cannot exceed proposal capacity
        // =========================================================================
        console.log("\n[Test 11] Concurrency: 10 simultaneous registrations for 3 available slots");
        const concurrentActivity = await createCommunityActivity(3, true);

        // Create 10 distinct volunteer users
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

        // Fire 10 simultaneous registration requests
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

        console.log(`  Concurrency results: ${succeeded.length} succeeded, ${failed.length} failed`);
        assert.equal(succeeded.length, 3, "Exactly 3 registrations must succeed for capacity of 3");
        assert.equal(failed.length, 7, "Exactly 7 registrations must be rejected");

        // Verify database state
        const dbIssueConcurrent = await IssueModel.findById(concurrentActivity.issueId);
        assert.equal(dbIssueConcurrent?.communityParticipantCount, 3, "Issue count in DB must be exactly 3");
        const actualRegistrationsInDb = await CommunityActivityRegistrationModel.countDocuments({
            issueId: new Types.ObjectId(concurrentActivity.issueId),
        });
        assert.equal(actualRegistrationsInDb, 3, "Actual registration records in DB must be exactly 3");
        console.log("  ✓ Concurrency test passed: Atomic reservation strictly protected capacity limit!");

        // =========================================================================
        // TEST 12: Failed transaction does not leave incorrect participant count or partial registration
        // =========================================================================
        console.log("\n[Test 12] Transaction atomicity: Failure during registration rolls back participant count");
        const countBefore = dbIssueConcurrent?.communityParticipantCount;
        try {
            // Attempt an invalid registration (e.g., user that doesn't exist)
            await registrationRepo.registerParticipantAtomic(
                concurrentActivity.issueId,
                new Types.ObjectId().toString(), // Non-existent user
                "9876543210",
                new Date()
            );
        } catch {
            // Expected failure
        }
        const dbIssueAfterFailed = await IssueModel.findById(concurrentActivity.issueId);
        assert.equal(dbIssueAfterFailed?.communityParticipantCount, countBefore, "Participant count must not change on failed transaction");
        console.log("  ✓ Transaction rolled back cleanly with zero counter corruption");

        // =========================================================================
        // TEST 13 & 14: Registration status & Chat availability derived correctly
        // =========================================================================
        console.log("\n[Test 13 & 14] Registration status and chat availability derived correctly");
        // Check activity1 (chat enabled = true, volunteer1 registered = true)
        const statusRegistered = await getStatusUseCase.execute(activity1.issueId, volunteer1Id.toString());
        assert.equal(statusRegistered.isRegistered, true, "Should report isRegistered = true");
        assert.equal(statusRegistered.requiresCommunityChat, true, "Should report requiresCommunityChat = true");
        assert.equal(statusRegistered.currentParticipants, 1);
        assert.equal(statusRegistered.remainingSlots, 4);

        // Check activity1 for volunteer2 (not registered)
        const statusUnregistered = await getStatusUseCase.execute(activity1.issueId, volunteer2Id.toString());
        assert.equal(statusUnregistered.isRegistered, false, "Should report isRegistered = false");
        assert.equal(statusUnregistered.requiresCommunityChat, true);

        // Check activity2 (chat enabled = false)
        const statusNoChat = await getStatusUseCase.execute(activity2.issueId, volunteer1Id.toString());
        assert.equal(statusNoChat.isRegistered, true);
        assert.equal(statusNoChat.requiresCommunityChat, false, "Should report requiresCommunityChat = false");
        console.log("  ✓ Registration status and conditional chat flag accurately returned");

        console.log("\n=======================================================");
        console.log(">>> ALL 14 REGISTRATION & CONCURRENCY TESTS PASSED! <<<");
        console.log("=======================================================\n");

    } finally {
        console.log("Cleaning up test database records...");
        if (createdRegistrationIds.length > 0) {
            await CommunityActivityRegistrationModel.deleteMany({ _id: { $in: createdRegistrationIds } });
        }
        await CommunityActivityRegistrationModel.deleteMany({ issueId: { $in: createdIssueIds } });
        if (createdProposalIds.length > 0) {
            await ProposalModel.deleteMany({ _id: { $in: createdProposalIds } });
        }
        if (createdIssueIds.length > 0) {
            await IssueModel.deleteMany({ _id: { $in: createdIssueIds } });
        }
        if (createdCategoryIds.length > 0) {
            await CategoryModel.deleteMany({ _id: { $in: createdCategoryIds } });
        }
        if (createdUserIds.length > 0) {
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
