import "./helpers/loadTestEnv.ts";
import { resolveSafeTestMongoUri } from "./helpers/janFixFundsTestHelper.ts";
import assert from "node:assert/strict";
import mongoose, { Types } from "mongoose";
import type { Response } from "express";
import { IssueStatus } from "../domain/enums/IssueStatus.ts";
import { IssueVisibility } from "../domain/enums/IssueVisibility.ts";
import { Role } from "../domain/enums/Role.ts";
import { AccountStatus } from "../domain/enums/AccountStatus.ts";
import { AuthProvider } from "../domain/enums/AuthProvider.ts";
import { IssueModel } from "../infrastructure/models/IssueModel.ts";
import { IssueVoteModel } from "../infrastructure/models/IssueVoteModel.ts";
import { CategoryModel } from "../infrastructure/models/CategoryModel.ts";
import { UserModel } from "../infrastructure/models/UserModel.ts";
import { IssueRepository } from "../infrastructure/repositories/IssueRepository.ts";
import { IssueVoteRepository } from "../infrastructure/repositories/IssueVoteRepository.ts";
import { GetFeedIssuesUseCase } from "../application/use-cases/issue/GetFeedIssuesUseCase.ts";
import { GetUserIssuesUseCase } from "../application/use-cases/issue/GetUserIssuesUseCase.ts";
import { AddIssueUpvoteUseCase } from "../application/use-cases/issue/AddIssueUpvoteUseCase.ts";
import { RemoveIssueUpvoteUseCase } from "../application/use-cases/issue/RemoveIssueUpvoteUseCase.ts";
import { IssueController } from "../presentation/controllers/issue/IssueController.ts";
import type { IIssueRepository } from "../domain/interface/IIssueRepository.ts";
import type { IIssueVoteRepository } from "../domain/interface/IIssueVoteRepository.ts";
import type { Issue } from "../domain/entities/Issue.ts";
import type { AuthRequest } from "../shared/types/AuthRequest.ts";


const mockStorageService = {
    upload: async () => ({} as never),
    getPresignedUrl: async (key: string) => `https://s3/mock-view/${key}`,
    delete: async () => {},
};

async function runUnitBatchCheck() {
    console.log("\n[Unit] Verifying GetFeedIssuesUseCase batches votes in a single call for 12 issues...");

    const twelveIssues: Issue[] = Array.from({ length: 12 }, (_, idx) => ({
        id: new Types.ObjectId().toString(),
        createdBy: new Types.ObjectId().toString(),
        title: `Feed Issue ${idx + 1}`,
        description: `Description ${idx + 1}`,
        category: new Types.ObjectId().toString(),
        images: [],
        visibility: IssueVisibility.PUBLIC,
        location: {
            address: `Street ${idx + 1}`,
            coordinates: { latitude: 10.0, longitude: 76.2 },
        },
        status: IssueStatus.REPORTED,
        isCommunityIssue: false,
        createdAt: new Date(),
        updatedAt: new Date(),
    }));

    const mockIssueRepo: IIssueRepository = {
        create: async () => { throw new Error("unused"); },
        findById: async () => null,
        findByUserId: async () => ({
            items: [],
            pagination: { totalItems: 0, page: 1, pageSize: 10, totalPages: 1 },
        }),
        findAllPaginated: async () => ({
            items: [],
            pagination: { totalItems: 0, page: 1, pageSize: 10, totalPages: 1 },
        }),
        findFeedIssues: async () => ({
            items: twelveIssues,
            pagination: { totalItems: 12, page: 1, pageSize: 12, totalPages: 1 },
        }),
        findReviewEligibleIssues: async () => { throw new Error("unused"); },
        findProviderIssues: async () => { throw new Error("unused"); },
        findProviderGoalReachedIssues: async () => { throw new Error("unused"); },
        findAdminFundReleaseIssues: async () => { throw new Error("unused"); },
        findAdminAwaitingCompletionIssues: async () => { throw new Error("unused"); },
        countReadyToReleaseIssues: async () => 0,
        countAwaitingCompletionIssues: async () => 0,
        update: async () => null,
        updateStatusIfEligible: async () => null,
        incrementRaisedAmount: async () => null,
        reserveFunding: async () => null,
        releaseReservedFunding: async () => null,
    };

    let batchCalls = 0;
    let countCalls = 0;
    let hasVotedCalls = 0;

    const mockVoteRepo: IIssueVoteRepository = {
        addVote: async () => true,
        removeVote: async () => true,
        countByIssueId: async () => {
            countCalls++;
            return 0;
        },
        hasUserVoted: async () => {
            hasVotedCalls++;
            return false;
        },
        getVoteSummariesByIssueIds: async (issueIds) => {
            batchCalls++;
            const map = new Map<string, { upvoteCount: number; hasUpvoted: boolean }>();
            issueIds.forEach((id, idx) => {
                map.set(id, { upvoteCount: idx, hasUpvoted: idx % 2 === 0 });
            });
            return map;
        },
    };

    const useCase = new GetFeedIssuesUseCase(mockIssueRepo, mockStorageService, mockVoteRepo);
    const result = await useCase.execute(new Types.ObjectId().toString(), 1, 12);

    assert.equal(result.items.length, 12);
    assert.equal(batchCalls, 1, "Must fetch vote summaries in a single batched call for 12 issues");
    assert.equal(countCalls, 0, "Must never call per-issue countByIssueId");
    assert.equal(hasVotedCalls, 0, "Must never call per-issue hasUserVoted");
    assert.equal(result.items[0]?.upvoteCount, 0);
    assert.equal(result.items[0]?.hasUpvoted, true);
    assert.equal(result.items[3]?.upvoteCount, 3);
    assert.equal(result.items[3]?.hasUpvoted, false);
    console.log("  ✓ Unit check passed (1 batched call for 12 issues, 0 per-issue calls).");
}

async function runIntegrationTests() {
    await runUnitBatchCheck();

    console.log("\n[Integration] Starting Batch Upvote Enrichment DB Tests...");
    const mongoUri = resolveSafeTestMongoUri();

    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });
    await CategoryModel.init();
    await UserModel.init();
    await IssueModel.init();
    await IssueVoteModel.init();

    const uniqueSuffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const creatorId = new Types.ObjectId();
    const voterAId = new Types.ObjectId();
    const voterBId = new Types.ObjectId();

    const category = await CategoryModel.create({
        name: `BatchVoteCat_${uniqueSuffix}`,
        description: "Test category for vote batching",
        isActive: true,
    });

    await UserModel.create([
        {
            _id: creatorId,
            fullName: "Creator Citizen",
            email: `creator_batch_${uniqueSuffix}@example.com`,
            password: "HashedPassword123!",
            roles: [Role.USER],
            isVerified: true,
            accountStatus: AccountStatus.ACTIVE,
            authProvider: AuthProvider.LOCAL,
        },
        {
            _id: voterAId,
            fullName: "Voter Alpha",
            email: `votera_batch_${uniqueSuffix}@example.com`,
            password: "HashedPassword123!",
            roles: [Role.USER],
            isVerified: true,
            accountStatus: AccountStatus.ACTIVE,
            authProvider: AuthProvider.LOCAL,
        },
        {
            _id: voterBId,
            fullName: "Voter Beta",
            email: `voterb_batch_${uniqueSuffix}@example.com`,
            password: "HashedPassword123!",
            roles: [Role.USER],
            isVerified: true,
            accountStatus: AccountStatus.ACTIVE,
            authProvider: AuthProvider.LOCAL,
        },
    ]);

    const baseTime = Date.now();
    const createdIssues = await IssueModel.insertMany([
        {
            title: `BatchIssue1_${uniqueSuffix}`,
            description: "Issue with 2 votes",
            category: category._id,
            createdBy: creatorId,
            visibility: IssueVisibility.PUBLIC,
            status: IssueStatus.REPORTED,
            isCommunityIssue: false,
            location: { address: "Road 1", coordinates: { latitude: 10, longitude: 76 } },
            createdAt: new Date(baseTime - 1000),
        },
        {
            title: `BatchIssue2_${uniqueSuffix}`,
            description: "Issue with 1 vote from B",
            category: category._id,
            createdBy: creatorId,
            visibility: IssueVisibility.PUBLIC,
            status: IssueStatus.VERIFIED,
            isCommunityIssue: false,
            location: { address: "Road 2", coordinates: { latitude: 10.1, longitude: 76.1 } },
            createdAt: new Date(baseTime - 2000),
        },
        {
            title: `BatchIssue3_${uniqueSuffix}`,
            description: "Issue with 0 votes",
            category: category._id,
            createdBy: creatorId,
            visibility: IssueVisibility.PUBLIC,
            status: IssueStatus.REPORTED,
            isCommunityIssue: false,
            location: { address: "Road 3", coordinates: { latitude: 10.2, longitude: 76.2 } },
            createdAt: new Date(baseTime - 3000),
        },
        {
            title: `BatchCommunity4_${uniqueSuffix}`,
            description: "Community activity with 1 vote from A",
            category: category._id,
            createdBy: creatorId,
            visibility: IssueVisibility.PUBLIC,
            status: IssueStatus.PLANNED,
            isCommunityIssue: true,
            location: { address: "Canal Rd", coordinates: { latitude: 10.3, longitude: 76.3 } },
            createdAt: new Date(baseTime - 4000),
        },
    ]);

    const [issue1, issue2, issue3, community4] = createdIssues;
    assert(issue1 && issue2 && issue3 && community4);

    try {
        await IssueVoteModel.create([
            { issueId: issue1._id, userId: voterAId },
            { issueId: issue1._id, userId: voterBId },
            { issueId: issue2._id, userId: voterBId },
            { issueId: community4._id, userId: voterAId },
        ]);

        const issueRepo = new IssueRepository();
        const voteRepo = new IssueVoteRepository();
        const getFeedUseCase = new GetFeedIssuesUseCase(issueRepo, mockStorageService, voteRepo);
        const getUserIssuesUseCase = new GetUserIssuesUseCase(issueRepo, mockStorageService, voteRepo);
        const addVoteUseCase = new AddIssueUpvoteUseCase(issueRepo, voteRepo);
        const removeVoteUseCase = new RemoveIssueUpvoteUseCase(issueRepo, voteRepo);

        // Spy on IssueVoteModel static query methods to verify a single DB aggregation per list request
        const originalAggregate = IssueVoteModel.aggregate.bind(IssueVoteModel);
        const originalCountDocuments = IssueVoteModel.countDocuments.bind(IssueVoteModel);
        const originalExists = IssueVoteModel.exists.bind(IssueVoteModel);

        let aggregateCalls = 0;
        let countDocsCalls = 0;
        let existsCalls = 0;

        IssueVoteModel.aggregate = ((...args: Parameters<typeof IssueVoteModel.aggregate>) => {
            aggregateCalls++;
            return originalAggregate(...args);
        }) as typeof IssueVoteModel.aggregate;

        IssueVoteModel.countDocuments = ((...args: Parameters<typeof IssueVoteModel.countDocuments>) => {
            countDocsCalls++;
            return originalCountDocuments(...args);
        }) as typeof IssueVoteModel.countDocuments;

        IssueVoteModel.exists = ((...args: Parameters<typeof IssueVoteModel.exists>) => {
            existsCalls++;
            return originalExists(...args);
        }) as typeof IssueVoteModel.exists;

        try {
            // 1. Authenticated Voter A loads feed (all 4 test issues matched by unique search prefix)
            const feedA = await getFeedUseCase.execute(voterAId.toString(), 1, 10, {
                search: uniqueSuffix,
            });
            assert.equal(feedA.items.length, 4);
            assert.equal(aggregateCalls, 1, "Feed listing must issue exactly 1 vote aggregation query");
            assert.equal(countDocsCalls, 0, "Feed listing must not execute per-issue countDocuments");
            assert.equal(existsCalls, 0, "Feed listing must not execute per-issue exists");

            const byIdA = new Map(feedA.items.map((item) => [item.id, item]));
            assert.equal(byIdA.get(issue1._id.toString())?.upvoteCount, 2);
            assert.equal(byIdA.get(issue1._id.toString())?.hasUpvoted, true);
            assert.equal(byIdA.get(issue2._id.toString())?.upvoteCount, 1);
            assert.equal(byIdA.get(issue2._id.toString())?.hasUpvoted, false);
            assert.equal(byIdA.get(issue3._id.toString())?.upvoteCount, 0);
            assert.equal(byIdA.get(issue3._id.toString())?.hasUpvoted, false);
            assert.equal(byIdA.get(community4._id.toString())?.upvoteCount, 1);
            assert.equal(byIdA.get(community4._id.toString())?.hasUpvoted, true);

            // Ensure no voter IDs or private voting fields leak into feed DTOs
            const serializedFeedA = JSON.stringify(feedA.items);
            assert.equal(serializedFeedA.includes(voterAId.toString()), false, "Voter A ID must not leak");
            assert.equal(serializedFeedA.includes(voterBId.toString()), false, "Voter B ID must not leak");

            // 2. Unauthenticated feed request returns accurate counts and hasUpvoted: false
            aggregateCalls = 0;
            const feedUnauth = await getFeedUseCase.execute(undefined, 1, 10, {
                search: uniqueSuffix,
            });
            assert.equal(aggregateCalls, 1);
            const byIdUnauth = new Map(feedUnauth.items.map((item) => [item.id, item]));
            assert.equal(byIdUnauth.get(issue1._id.toString())?.upvoteCount, 2);
            assert.equal(byIdUnauth.get(issue1._id.toString())?.hasUpvoted, false);
            assert.equal(byIdUnauth.get(issue2._id.toString())?.upvoteCount, 1);
            assert.equal(byIdUnauth.get(issue2._id.toString())?.hasUpvoted, false);
            assert.equal(byIdUnauth.get(issue3._id.toString())?.upvoteCount, 0);
            assert.equal(byIdUnauth.get(issue3._id.toString())?.hasUpvoted, false);

            // 3. Pagination & filtering preserve vote enrichment
            const page1 = await getFeedUseCase.execute(voterBId.toString(), 1, 2, {
                search: uniqueSuffix,
            });
            const page2 = await getFeedUseCase.execute(voterBId.toString(), 2, 2, {
                search: uniqueSuffix,
            });
            assert.equal(page1.items.length, 2);
            assert.equal(page1.pagination.totalItems, 4);
            assert.equal(page1.pagination.totalPages, 2);
            assert.equal(page2.items.length, 2);
            assert.equal(page1.items[0]?.hasUpvoted, true); // issue1 for voterB
            assert.equal(page1.items[1]?.hasUpvoted, true); // issue2 for voterB
            assert.equal(page2.items[0]?.upvoteCount, 0); // issue3
            assert.equal(page2.items[1]?.hasUpvoted, false); // community4 for voterB

            // 4. Community activities controller endpoint returns enriched DTOs
            const issueController = new IssueController(
                {} as never,
                {} as never,
                getUserIssuesUseCase,
                {} as never,
                getFeedUseCase,
                addVoteUseCase,
                removeVoteUseCase,
                {} as never,
                {} as never,
                {} as never
            );

            let capturedBody: Record<string, unknown> = {};
            let resolveController!: () => void;
            let rejectController!: (err: unknown) => void;
            const controllerDone = new Promise<void>((resolve, reject) => {
                resolveController = resolve;
                rejectController = reject;
            });
            const mockRes = {
                status() { return this; },
                json(payload: Record<string, unknown>) {
                    capturedBody = payload;
                    resolveController();
                    return this;
                },
            } as unknown as Response;

            issueController.getCommunityActivities(
                {
                    user: { userId: voterAId.toString(), roles: [Role.USER], activeMode: "USER" },
                    query: { page: "1", pageSize: "10", search: uniqueSuffix },
                } as unknown as AuthRequest,
                mockRes,
                (err?: unknown) => {
                    if (err) rejectController(err);
                    else resolveController();
                }
            );
            await controllerDone;

            const activityList = capturedBody.issues as Array<{ id: string; upvoteCount?: number; hasUpvoted?: boolean }>;
            assert.equal(activityList.length, 1);
            assert.equal(activityList[0]?.id, community4._id.toString());
            assert.equal(activityList[0]?.upvoteCount, 1);
            assert.equal(activityList[0]?.hasUpvoted, true);

            // 5. My-reports use case reuses batched vote summary helper
            const userReports = await getUserIssuesUseCase.execute(creatorId.toString(), 1, 10, {
                search: uniqueSuffix,
            });
            assert.equal(userReports.items.length, 4);
            const firstReport = userReports.items.find((r) => r.id === issue1._id.toString());
            assert.equal(firstReport?.upvoteCount, 2);
            assert.equal(firstReport?.hasUpvoted, false);

            // 6. Existing add/remove upvote endpoints remain consistent with subsequent list reads
            const addRes = await addVoteUseCase.execute(issue3._id.toString(), voterAId.toString());
            assert.equal(addRes.upvoteCount, 1);
            assert.equal(addRes.hasUpvoted, true);

            const feedAfterAdd = await getFeedUseCase.execute(voterAId.toString(), 1, 10, {
                search: uniqueSuffix,
            });
            const refreshedIssue3 = feedAfterAdd.items.find((i) => i.id === issue3._id.toString());
            assert.equal(refreshedIssue3?.upvoteCount, 1);
            assert.equal(refreshedIssue3?.hasUpvoted, true);

            const removeRes = await removeVoteUseCase.execute(issue3._id.toString(), voterAId.toString());
            assert.equal(removeRes.upvoteCount, 0);
            assert.equal(removeRes.hasUpvoted, false);

            console.log("  ✓ Integration checks passed (counts, auth/unauth state, pagination, no N+1 queries, no voter leaks).");
        } finally {
            IssueVoteModel.aggregate = originalAggregate;
            IssueVoteModel.countDocuments = originalCountDocuments;
            IssueVoteModel.exists = originalExists;
        }
    } finally {
        await IssueVoteModel.deleteMany({
            issueId: { $in: createdIssues.map((i) => i._id) },
        });
        await IssueModel.deleteMany({
            _id: { $in: createdIssues.map((i) => i._id) },
        });
        await UserModel.deleteMany({
            _id: { $in: [creatorId, voterAId, voterBId] },
        });
        await CategoryModel.deleteMany({ _id: category._id });
        await mongoose.disconnect();
    }

    console.log("=== Feed Upvote Batching Tests Passed Successfully! ===");
}

runIntegrationTests().catch((err) => {
    console.error("Test execution failed:", err);
    process.exit(1);
});
