import "./helpers/loadTestEnv.ts";
import { resolveSafeTestMongoUri } from "./helpers/janFixFundsTestHelper.ts";
import assert from "node:assert/strict";
import mongoose, { Types } from "mongoose";

import { IssueStatus } from "../domain/enums/IssueStatus.ts";
import { IssueVisibility } from "../domain/enums/IssueVisibility.ts";
import { ProposalWindowStatus } from "../domain/enums/ProposalWindowStatus.ts";
import { ProviderType } from "../domain/enums/ProviderType.ts";
import { Role } from "../domain/enums/Role.ts";
import { AuthProvider } from "../domain/enums/AuthProvider.ts";
import { AccountStatus } from "../domain/enums/AccountStatus.ts";
import { ApplicationStatus } from "../domain/enums/ApplicationStatus.ts";
import { ProviderStatus } from "../domain/enums/ProviderStatus.ts";

import { CategoryModel } from "../infrastructure/models/CategoryModel.ts";
import { UserModel } from "../infrastructure/models/UserModel.ts";
import { IssueModel } from "../infrastructure/models/IssueModel.ts";
import { ProposalModel } from "../infrastructure/models/ProposalModel.ts";
import { PrivateIssueMemberModel } from "../infrastructure/models/PrivateIssueMemberModel.ts";

import { IssueRepository } from "../infrastructure/repositories/IssueRepository.ts";
import { ProposalRepository } from "../infrastructure/repositories/ProposalRepository.ts";
import { UserRepository } from "../infrastructure/repositories/UserRepository.ts";
import { PrivateIssueMemberRepository } from "../infrastructure/repositories/PrivateIssueMemberRepository.ts";
import { IssueCommentRepository } from "../infrastructure/repositories/IssueCommentRepository.ts";
import { IssueVoteRepository } from "../infrastructure/repositories/IssueVoteRepository.ts";
import { PrivateIssueAccessPolicy } from "../application/services/PrivateIssueAccessPolicy.ts";

import { GetFeedIssuesUseCase } from "../application/use-cases/issue/GetFeedIssuesUseCase.ts";
import { GetIssueByIdUseCase } from "../application/use-cases/issue/GetIssueByIdUseCase.ts";
import { GetIssueCommentsUseCase } from "../application/use-cases/issue/GetIssueCommentsUseCase.ts";
import { GetIssueUpvoteStatusUseCase } from "../application/use-cases/issue/GetIssueUpvoteStatusUseCase.ts";
import { GetProviderIssuesUseCase } from "../application/use-cases/provider/GetProviderIssuesUseCase.ts";
import { GetProviderIssueDetailsUseCase } from "../application/use-cases/provider/GetProviderIssueDetailsUseCase.ts";
import { SubmitProposalUseCase } from "../application/use-cases/provider/SubmitProposalUseCase.ts";

import type { IStorageService } from "../application/services/IStorageService.ts";
import ApiError from "../shared/utils/apiError.ts";
import { HttpStatusCode } from "../shared/enums/HttpStatusCode.ts";


const mockStorageService: IStorageService = {
    upload: async () => ({
        key: "mock.jpg",
        originalName: "mock.jpg",
        mimeType: "image/jpeg",
        size: 100,
        url: "https://example.com/mock.jpg",
    }),
    getPresignedUrl: async (key: string) => `https://signed.example.com/${key}`,
    delete: async () => {},
};

async function runTests() {
    console.log("=== Starting Private Issue Lifecycle Regression Tests ===");
    const mongoUri = resolveSafeTestMongoUri();
    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });

    const createdCategoryIds: Types.ObjectId[] = [];
    const createdUserIds: Types.ObjectId[] = [];
    const createdIssueIds: Types.ObjectId[] = [];
    const createdProposalIds: Types.ObjectId[] = [];

    const now = new Date();

    try {
        const matchingCat = await CategoryModel.create({
            name: `PrivCatMatch_${Date.now()}`,
            description: "Match",
            isActive: true,
        });
        const wrongCat = await CategoryModel.create({
            name: `PrivCatWrong_${Date.now()}`,
            description: "Wrong",
            isActive: true,
        });
        createdCategoryIds.push(matchingCat._id, wrongCat._id);

        const reporterId = new Types.ObjectId();
        const addedMemberId = new Types.ObjectId();
        const outsiderUserId = new Types.ObjectId();
        const adminId = new Types.ObjectId();
        const eligibleProviderId = new Types.ObjectId();
        const wrongCatProviderId = new Types.ObjectId();
        createdUserIds.push(
            reporterId,
            addedMemberId,
            outsiderUserId,
            adminId,
            eligibleProviderId,
            wrongCatProviderId,
        );

        await UserModel.create([
            {
                _id: reporterId,
                fullName: "Reporter User",
                email: `rep_${Date.now()}@test.com`,
                password: "hash",
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
                roles: [Role.USER],
            },
            {
                _id: addedMemberId,
                fullName: "Added Member",
                email: `mem_${Date.now()}@test.com`,
                password: "hash",
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
                roles: [Role.USER],
            },
            {
                _id: outsiderUserId,
                fullName: "Outsider User",
                email: `out_${Date.now()}@test.com`,
                password: "hash",
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
                roles: [Role.USER],
            },
            {
                _id: adminId,
                fullName: "Admin User",
                email: `adm_priv_${Date.now()}@test.com`,
                password: "hash",
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
                roles: [Role.ADMIN],
            },
            {
                _id: eligibleProviderId,
                fullName: "Eligible Provider",
                email: `elig_prov_${Date.now()}@test.com`,
                password: "hash",
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
                roles: [Role.USER, Role.SERVICE_PROVIDER],
                activeMode: "SERVICE_PROVIDER",
                providerProfile: {
                    identity: { providerType: ProviderType.INDIVIDUAL, providerName: "Elig Pro", phone: "9000000001" },
                    workPreferences: { categoriesWillingToWork: [matchingCat._id.toString()] },
                    status: { applicationStatus: ApplicationStatus.APPROVED, providerStatus: ProviderStatus.ACTIVE },
                },
            },
            {
                _id: wrongCatProviderId,
                fullName: "Wrong Cat Provider",
                email: `wrong_prov_${Date.now()}@test.com`,
                password: "hash",
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
                roles: [Role.USER, Role.SERVICE_PROVIDER],
                activeMode: "SERVICE_PROVIDER",
                providerProfile: {
                    identity: { providerType: ProviderType.INDIVIDUAL, providerName: "Wrong Pro", phone: "9000000002" },
                    workPreferences: { categoriesWillingToWork: [wrongCat._id.toString()] },
                    status: { applicationStatus: ApplicationStatus.APPROVED, providerStatus: ProviderStatus.ACTIVE },
                },
            },
        ]);

        const privReportedId = new Types.ObjectId();
        const privVerifiedId = new Types.ObjectId();
        const privPermissionPendingId = new Types.ObjectId();
        const privGoalReachedId = new Types.ObjectId();
        const privResolvedId = new Types.ObjectId();
        createdIssueIds.push(
            privReportedId,
            privVerifiedId,
            privPermissionPendingId,
            privGoalReachedId,
            privResolvedId,
        );

        await IssueModel.create([
            {
                _id: privReportedId,
                createdBy: reporterId,
                title: "Private Reported Issue",
                description: "Unverified private issue",
                category: matchingCat._id,
                visibility: IssueVisibility.PRIVATE,
                status: IssueStatus.REPORTED,
                location: { address: "Priv Rd 1", coordinates: { latitude: 10, longitude: 76 } },
                images: [],
            },
            {
                _id: privVerifiedId,
                createdBy: reporterId,
                title: "Private Verified Issue",
                description: "Verified private issue",
                category: matchingCat._id,
                visibility: IssueVisibility.PRIVATE,
                status: IssueStatus.VERIFIED,
                proposalOpenedAt: now,
                proposalDeadlineAt: new Date(now.getTime() + 5 * 86400000),
                proposalWindowStatus: ProposalWindowStatus.OPEN,
                location: { address: "Priv Rd 2", coordinates: { latitude: 10, longitude: 76 } },
                images: [],
            },
            {
                _id: privPermissionPendingId,
                createdBy: reporterId,
                title: "Private Permission Pending",
                description: "Selected private NOC pending",
                category: matchingCat._id,
                visibility: IssueVisibility.PRIVATE,
                status: IssueStatus.PERMISSION_PENDING,
                selectedProposalId: new Types.ObjectId(),
                location: { address: "Priv Rd 3", coordinates: { latitude: 10, longitude: 76 } },
                images: [],
            },
            {
                _id: privGoalReachedId,
                createdBy: reporterId,
                title: "Private Goal Reached",
                description: "Selected private goal reached",
                category: matchingCat._id,
                visibility: IssueVisibility.PRIVATE,
                status: IssueStatus.GOAL_REACHED,
                selectedProposalId: new Types.ObjectId(),
                location: { address: "Priv Rd 4", coordinates: { latitude: 10, longitude: 76 } },
                images: [],
            },
            {
                _id: privResolvedId,
                createdBy: reporterId,
                title: "Private Resolved",
                description: "Resolved private issue",
                category: matchingCat._id,
                visibility: IssueVisibility.PRIVATE,
                status: IssueStatus.RESOLVED,
                selectedProposalId: new Types.ObjectId(),
                location: { address: "Priv Rd 5", coordinates: { latitude: 10, longitude: 76 } },
                images: [],
            },
        ]);

        // Add addedMemberId as explicit private member for post-approval issues
        await PrivateIssueMemberModel.create([
            { issueId: privVerifiedId, userId: addedMemberId, addedBy: reporterId },
            { issueId: privPermissionPendingId, userId: addedMemberId, addedBy: reporterId },
            { issueId: privGoalReachedId, userId: addedMemberId, addedBy: reporterId },
            { issueId: privResolvedId, userId: addedMemberId, addedBy: reporterId },
        ]);

        const issueRepo = new IssueRepository();
        const proposalRepo = new ProposalRepository();
        const userRepo = new UserRepository();
        const memberRepo = new PrivateIssueMemberRepository();
        const commentRepo = new IssueCommentRepository();
        const voteRepo = new IssueVoteRepository();
        const accessPolicy = new PrivateIssueAccessPolicy(memberRepo);

        const getFeedUseCase = new GetFeedIssuesUseCase(issueRepo, mockStorageService);
        const getIssueByIdUseCase = new GetIssueByIdUseCase(issueRepo, mockStorageService, proposalRepo, userRepo, memberRepo);
        const getCommentsUseCase = new GetIssueCommentsUseCase(issueRepo, commentRepo, accessPolicy);
        const getUpvoteStatusUseCase = new GetIssueUpvoteStatusUseCase(issueRepo, voteRepo, accessPolicy);
        const getProviderIssuesUseCase = new GetProviderIssuesUseCase(issueRepo, proposalRepo, mockStorageService, userRepo);
        const getProviderIssueDetailsUseCase = new GetProviderIssueDetailsUseCase(issueRepo, proposalRepo, mockStorageService);
        const submitProposalUseCase = new SubmitProposalUseCase(issueRepo, proposalRepo, userRepo);

        // 1. Private REPORTED: all users can see it in feed & lookup; providers CANNOT discover, inspect, or propose
        console.log("1. Testing Private REPORTED visibility rules...");
        const outsiderFeed = await getFeedUseCase.execute(outsiderUserId.toString(), 1, 50, { visibility: IssueVisibility.PRIVATE });
        assert(outsiderFeed.items.some((i) => i.id === privReportedId.toString()), "All users see private REPORTED issue");
        const outsiderReportedDetail = await getIssueByIdUseCase.execute(privReportedId.toString(), outsiderUserId.toString(), [Role.USER]);
        assert.equal(outsiderReportedDetail.id, privReportedId.toString());

        const providerFeed = await getProviderIssuesUseCase.execute(eligibleProviderId.toString(), 1, 50);
        assert(!providerFeed.items.some((i) => i.id === privReportedId.toString()), "Providers must NOT discover private REPORTED");
        await assert.rejects(
            () => getProviderIssueDetailsUseCase.execute(privReportedId.toString(), eligibleProviderId.toString()),
            (e: unknown) => e instanceof ApiError && e.statusCode === HttpStatusCode.FORBIDDEN
        );
        await assert.rejects(
            () => submitProposalUseCase.execute(privReportedId.toString(), eligibleProviderId.toString(), {
                estimatedTeamSize: 2,
                estimatedDurationHours: 4,
                budgetItems: [{ heading: "H", amountRupees: 100 }],
                executionRoadmap: [{ heading: "S", description: "D", startTime: "09:00", endTime: "11:00" }],
            }, now),
            (e: unknown) => e instanceof ApiError && e.statusCode === HttpStatusCode.FORBIDDEN
        );

        // 2. Private VERIFIED & subsequent statuses: reporter + member YES, outsider NO across feed/detail/comments/upvotes, admin YES
        console.log("2. Testing Private VERIFIED -> RESOLVED user & member isolation...");
        for (const restrictedId of [privVerifiedId, privPermissionPendingId, privGoalReachedId, privResolvedId]) {
            const idStr = restrictedId.toString();
            assert(!outsiderFeed.items.some((i) => i.id === idStr), `Outsider feed must NOT see ${idStr}`);

            await assert.rejects(
                () => getIssueByIdUseCase.execute(idStr, outsiderUserId.toString(), [Role.USER]),
                (e: unknown) => e instanceof ApiError && e.statusCode === HttpStatusCode.FORBIDDEN
            );
            await assert.rejects(
                () => getCommentsUseCase.execute(idStr, outsiderUserId.toString()),
                (e: unknown) => e instanceof ApiError && e.statusCode === HttpStatusCode.FORBIDDEN
            );
            await assert.rejects(
                () => getUpvoteStatusUseCase.execute(idStr, outsiderUserId.toString()),
                (e: unknown) => e instanceof ApiError && e.statusCode === HttpStatusCode.FORBIDDEN
            );

            // Reporter, added member, and Admin retain access
            const [repRes, memRes, admRes] = await Promise.all([
                getIssueByIdUseCase.execute(idStr, reporterId.toString(), [Role.USER]),
                getIssueByIdUseCase.execute(idStr, addedMemberId.toString(), [Role.USER]),
                getIssueByIdUseCase.execute(idStr, adminId.toString(), [Role.ADMIN]),
            ]);
            assert.equal(repRes.id, idStr);
            assert.equal(memRes.id, idStr);
            assert.equal(admRes.id, idStr);

            // Added member can read comments/upvotes
            await getCommentsUseCase.execute(idStr, addedMemberId.toString());
            await getUpvoteStatusUseCase.execute(idStr, addedMemberId.toString());
        }

        // Feed returns verified/post-approval private issues to reporter and added member
        const memberFeed = await getFeedUseCase.execute(addedMemberId.toString(), 1, 50, { visibility: IssueVisibility.PRIVATE });
        assert(memberFeed.items.some((i) => i.id === privVerifiedId.toString()));
        assert(memberFeed.items.some((i) => i.id === privPermissionPendingId.toString()));
        assert(memberFeed.items.some((i) => i.id === privResolvedId.toString()));

        // 3. Private VERIFIED: eligible provider CAN discover, view details & submit proposal; wrong-category provider blocked!
        console.log("3. Testing Private VERIFIED provider discovery, detail access & proposal rules...");
        assert(providerFeed.items.some((i) => i.id === privVerifiedId.toString()), "Eligible provider discovers VERIFIED private issue");
        const provDetail = await getProviderIssueDetailsUseCase.execute(privVerifiedId.toString(), eligibleProviderId.toString());
        assert.equal(provDetail.id, privVerifiedId.toString());

        const submittedProp = await submitProposalUseCase.execute(privVerifiedId.toString(), eligibleProviderId.toString(), {
            estimatedTeamSize: 2,
            estimatedDurationHours: 4,
            budgetItems: [{ heading: "Repair", amountRupees: 1500 }],
            executionRoadmap: [{ heading: "Work", description: "Fix", startTime: "09:00", endTime: "12:00" }],
        }, now);
        createdProposalIds.push(new Types.ObjectId(submittedProp.id));

        await assert.rejects(
            () => submitProposalUseCase.execute(privVerifiedId.toString(), wrongCatProviderId.toString(), {
                estimatedTeamSize: 2,
                estimatedDurationHours: 4,
                budgetItems: [{ heading: "Repair", amountRupees: 1500 }],
                executionRoadmap: [{ heading: "Work", description: "Fix", startTime: "09:00", endTime: "12:00" }],
            }, now),
            (e: unknown) => e instanceof ApiError && e.statusCode === HttpStatusCode.FORBIDDEN
        );

        // Uninvolved provider cannot inspect post-selection private issue details
        await assert.rejects(
            () => getProviderIssueDetailsUseCase.execute(privPermissionPendingId.toString(), eligibleProviderId.toString()),
            (e: unknown) => e instanceof ApiError && e.statusCode === HttpStatusCode.FORBIDDEN
        );

        console.log("=== ALL PRIVATE ISSUE LIFECYCLE REGRESSION TESTS PASSED! ===");
    } finally {
        await Promise.all([
            PrivateIssueMemberModel.deleteMany({ issueId: { $in: createdIssueIds } }),
            ProposalModel.deleteMany({ _id: { $in: createdProposalIds } }),
            IssueModel.deleteMany({ _id: { $in: createdIssueIds } }),
            CategoryModel.deleteMany({ _id: { $in: createdCategoryIds } }),
            UserModel.deleteMany({ _id: { $in: createdUserIds } }),
        ]);
        await mongoose.disconnect();
    }
}

runTests().catch((err) => {
    console.error("Private issue regression test failed:", err);
    process.exit(1);
});
