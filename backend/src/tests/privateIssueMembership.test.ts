import "./helpers/loadTestEnv.ts";
import { resolveSafeTestMongoUri } from "./helpers/janFixFundsTestHelper.ts";
import assert from "node:assert/strict";
import mongoose, { Types } from "mongoose";

import { IssueStatus } from "../domain/enums/IssueStatus.ts";
import { IssueVisibility } from "../domain/enums/IssueVisibility.ts";
import { Role } from "../domain/enums/Role.ts";
import { AuthProvider } from "../domain/enums/AuthProvider.ts";
import { AccountStatus } from "../domain/enums/AccountStatus.ts";
import { NotificationType } from "../domain/enums/NotificationType.ts";

import { CategoryModel } from "../infrastructure/models/CategoryModel.ts";
import { UserModel } from "../infrastructure/models/UserModel.ts";
import { IssueModel } from "../infrastructure/models/IssueModel.ts";
import { PrivateIssueMemberModel } from "../infrastructure/models/PrivateIssueMemberModel.ts";
import { NotificationModel } from "../infrastructure/models/NotificationModel.ts";

import { IssueRepository } from "../infrastructure/repositories/IssueRepository.ts";
import { UserRepository } from "../infrastructure/repositories/UserRepository.ts";
import { PrivateIssueMemberRepository } from "../infrastructure/repositories/PrivateIssueMemberRepository.ts";
import { NotificationRepository } from "../infrastructure/repositories/NotificationRepository.ts";
import { PrivateIssueAccessPolicy } from "../application/services/PrivateIssueAccessPolicy.ts";

import { SearchPrivateIssueUsersUseCase } from "../application/use-cases/issue/SearchPrivateIssueUsersUseCase.ts";
import { AddPrivateIssueMembersUseCase } from "../application/use-cases/issue/AddPrivateIssueMembersUseCase.ts";
import { GetIssueByIdUseCase } from "../application/use-cases/issue/GetIssueByIdUseCase.ts";
import type { IStorageService } from "../application/services/IStorageService.ts";
import ApiError from "../shared/utils/apiError.ts";

class MockStorageService implements IStorageService {
    async upload() {
        return { key: "k", originalName: "f.jpg", mimeType: "image/jpeg", size: 100, url: "https://example.com/f.jpg" };
    }
    async getPresignedUrl(key: string) {
        return `https://cdn.example.com/${key}`;
    }
    async delete() {}
}

async function runPrivateIssueMembershipTests() {
    console.log("=== JanFix Private Issue Membership & Restricted Access Test Suite ===");

    const mongoUri = resolveSafeTestMongoUri();

    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });
    await Promise.all([
        CategoryModel.init(),
        UserModel.init(),
        IssueModel.init(),
        PrivateIssueMemberModel.init(),
        NotificationModel.init(),
    ]);

    const issueRepo = new IssueRepository();
    const userRepo = new UserRepository();
    const memberRepo = new PrivateIssueMemberRepository();
    const notifRepo = new NotificationRepository();
    const accessPolicy = new PrivateIssueAccessPolicy(memberRepo);
    const mockStorage = new MockStorageService();

    const searchUsersUseCase = new SearchPrivateIssueUsersUseCase(issueRepo, memberRepo);
    const addMembersUseCase = new AddPrivateIssueMembersUseCase(
        issueRepo,
        userRepo,
        memberRepo,
        notifRepo
    );
    const getIssueByIdUseCase = new GetIssueByIdUseCase(
        issueRepo,
        mockStorage,
        undefined,
        userRepo,
        memberRepo
    );

    const createdCategoryIds: Types.ObjectId[] = [];
    const createdUserIds: Types.ObjectId[] = [];
    const createdIssueIds: Types.ObjectId[] = [];

    try {
        const category = await CategoryModel.create({
            name: `Private Test Cat ${Date.now()}`,
            description: "Test",
            isActive: true,
        });
        createdCategoryIds.push(category._id);

        const reporterId = new Types.ObjectId();
        const memberId = new Types.ObjectId();
        const outsiderId = new Types.ObjectId();
        const blockedId = new Types.ObjectId();

        await UserModel.create([
            {
                _id: reporterId,
                fullName: "Arun Reporter",
                email: `priv_rep_${Date.now()}@test.org`,
                password: "hash",
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
                activeMode: "USER",
                isVerified: true,
                roles: [Role.USER],
            },
            {
                _id: memberId,
                fullName: "Arun Member",
                email: `priv_mem_${Date.now()}@test.org`,
                password: "hash",
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
                activeMode: "USER",
                isVerified: true,
                roles: [Role.USER],
            },
            {
                _id: outsiderId,
                fullName: "Bob Outsider",
                email: `priv_out_${Date.now()}@test.org`,
                password: "hash",
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
                activeMode: "USER",
                isVerified: true,
                roles: [Role.USER],
            },
            {
                _id: blockedId,
                fullName: "Arun Blocked",
                email: `priv_blk_${Date.now()}@test.org`,
                password: "hash",
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.BLOCKED,
                activeMode: "USER",
                isVerified: true,
                roles: [Role.USER],
            },
        ]);
        createdUserIds.push(reporterId, memberId, outsiderId, blockedId);

        const verifiedPrivateIssue = await IssueModel.create({
            createdBy: reporterId,
            title: "Verified Private Issue",
            description: "Restricted access issue",
            category: category._id,
            visibility: IssueVisibility.PRIVATE,
            location: { address: "Secret St", coordinates: { latitude: 12.97, longitude: 77.59 } },
            status: IssueStatus.VERIFIED,
        });
        createdIssueIds.push(verifiedPrivateIssue._id);

        // 1. Autocomplete search
        console.log("\n[Test 1] Autocomplete search excludes reporter and blocked users");
        const searchRes = await searchUsersUseCase.execute(
            verifiedPrivateIssue._id.toString(),
            reporterId.toString(),
            "Aru"
        );
        assert(searchRes.some((u) => u.id === memberId.toString()), "Should find Arun Member");
        assert(!searchRes.some((u) => u.id === reporterId.toString()), "Must exclude reporter");
        assert(!searchRes.some((u) => u.id === blockedId.toString()), "Must exclude blocked user");

        await assert.rejects(
            () => searchUsersUseCase.execute(verifiedPrivateIssue._id.toString(), outsiderId.toString(), "Aru"),
            (err: unknown) => err instanceof ApiError && err.statusCode === 403
        );
        console.log("  ✓ Autocomplete search passed");

        // 2. Add members + notifications + duplicate prevention
        console.log("\n[Test 2] Add members, create notification, and prevent duplicates");
        const addRes = await addMembersUseCase.execute(
            verifiedPrivateIssue._id.toString(),
            reporterId.toString(),
            [memberId.toString()]
        );
        assert.deepEqual(addRes.addedUserIds, [memberId.toString()]);

        const notifs = await NotificationModel.find({
            recipientId: memberId,
            issueId: verifiedPrivateIssue._id,
            type: NotificationType.PRIVATE_ISSUE_MEMBER_ADDED,
        });
        assert.equal(notifs.length, 1, "Added member must receive 1 notification");

        // Duplicate add should not create a second notification
        const dupRes = await addMembersUseCase.execute(
            verifiedPrivateIssue._id.toString(),
            reporterId.toString(),
            [memberId.toString()]
        );
        assert.deepEqual(dupRes.addedUserIds, []);
        assert.deepEqual(dupRes.alreadyMemberUserIds, [memberId.toString()]);
        console.log("  ✓ Member addition, notification, and deduplication passed");

        // 3. Feed & direct lookup visibility
        console.log("\n[Test 3] Feed visibility & direct lookup");
        const memberFeed = await issueRepo.findFeedIssues(1, 20, undefined, memberId.toString());
        assert(memberFeed.items.some((i) => i.id === verifiedPrivateIssue._id.toString()));

        const outsiderFeed = await issueRepo.findFeedIssues(1, 20, undefined, outsiderId.toString());
        assert(!outsiderFeed.items.some((i) => i.id === verifiedPrivateIssue._id.toString()));

        const memberDetails = await getIssueByIdUseCase.execute(
            verifiedPrivateIssue._id.toString(),
            memberId.toString()
        );
        assert.equal(memberDetails.id, verifiedPrivateIssue._id.toString());

        await assert.rejects(
            () => getIssueByIdUseCase.execute(verifiedPrivateIssue._id.toString(), outsiderId.toString()),
            (err: unknown) => err instanceof ApiError && err.statusCode === 403
        );
        console.log("  ✓ Feed and direct lookup visibility passed");

        // 4. Access policy for donation & registration
        console.log("\n[Test 4] Access policy for donations and community registration");
        const issueEntity = await issueRepo.findById(verifiedPrivateIssue._id.toString());
        assert(issueEntity);
        assert.equal(await accessPolicy.canDonateToIssue(issueEntity, memberId.toString()), true);
        assert.equal(await accessPolicy.canDonateToIssue(issueEntity, outsiderId.toString()), false);
        assert.equal(await accessPolicy.canRegisterForActivity(issueEntity, memberId.toString()), true);
        assert.equal(await accessPolicy.canRegisterForActivity(issueEntity, outsiderId.toString()), false);
        console.log("  ✓ Access policy checks passed");

        console.log("\n=======================================================");
        console.log(">>> ALL PRIVATE ISSUE MEMBERSHIP TESTS PASSED! <<<");
        console.log("=======================================================\n");
    } finally {
        await NotificationModel.deleteMany({ issueId: { $in: createdIssueIds } });
        await PrivateIssueMemberModel.deleteMany({ issueId: { $in: createdIssueIds } });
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
    }
}

runPrivateIssueMembershipTests().catch((err) => {
    console.error("Private issue membership tests failed:", err);
    process.exit(1);
});
