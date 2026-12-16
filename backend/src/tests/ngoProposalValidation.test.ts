import assert from "node:assert/strict";
import http from "node:http";
import path from "node:path";
import mongoose, { Types } from "mongoose";
import dotenv from "dotenv";

dotenv.config({ path: path.resolve(process.cwd(), ".env") });
dotenv.config({ path: path.resolve(process.cwd(), "backend/.env") });
dotenv.config();

import app from "../app.ts";
import { IssueStatus } from "../domain/enums/IssueStatus.ts";
import { IssueVisibility } from "../domain/enums/IssueVisibility.ts";
import { Role } from "../domain/enums/Role.ts";
import { AuthProvider } from "../domain/enums/AuthProvider.ts";
import { AccountStatus } from "../domain/enums/AccountStatus.ts";
import { ApplicationStatus } from "../domain/enums/ApplicationStatus.ts";
import { ProviderStatus } from "../domain/enums/ProviderStatus.ts";
import { ProviderType } from "../domain/enums/ProviderType.ts";
import { ProposalFundingType } from "../domain/enums/ProposalFundingType.ts";
import { ProposalWindowStatus } from "../domain/enums/ProposalWindowStatus.ts";
import { IssueModel } from "../infrastructure/models/IssueModel.ts";
import { CategoryModel } from "../infrastructure/models/CategoryModel.ts";
import { UserModel } from "../infrastructure/models/UserModel.ts";
import { ProposalModel } from "../infrastructure/models/ProposalModel.ts";
import JwtService from "../infrastructure/services/JwtService.ts";
import { HttpStatusCode } from "../shared/enums/HttpStatusCode.ts";
import {
    submitProposalSchema,
    updateProposalSchema,
} from "../presentation/validators/provider/proposalValidators.ts";

const validRoadmap = [
    {
        heading: "Cleanup & Restoration",
        description: "Remove waste and restore public area",
        startTime: "08:00",
        endTime: "12:00",
        order: 0,
    },
];

async function runSchemaUnitChecks() {
    console.log("\n--- Part A: Zod Validator Unit Checks ---");

    // 1. Self-Funded by NGO + no budget items -> passes
    const selfFundedNoBudget = submitProposalSchema.safeParse({
        fundingType: ProposalFundingType.NGO_OWN_FUNDING,
        estimatedTeamSize: 4,
        estimatedDurationHours: 6,
        budgetItems: [],
        executionRoadmap: validRoadmap,
        ngoDetails: {
            requiresFunding: false,
            participationMode: "TEAM_ONLY",
            requiresCommunityChat: false,
        },
    });
    assert.equal(selfFundedNoBudget.success, true, "NGO self-funded with empty budgetItems must pass submitProposalSchema");
    assert.equal(selfFundedNoBudget.data?.fundingType, ProposalFundingType.NGO_OWN_FUNDING);

    // 2. Self-Funded by NGO + budget items -> passes
    const selfFundedWithBudget = submitProposalSchema.safeParse({
        fundingType: ProposalFundingType.NGO_OWN_FUNDING,
        estimatedTeamSize: 4,
        estimatedDurationHours: 6,
        budgetItems: [{ heading: "Gloves", amountRupees: 400, amountPaise: 40000 }],
        executionRoadmap: validRoadmap,
        ngoDetails: {
            requiresFunding: false,
            participationMode: "TEAM_ONLY",
            requiresCommunityChat: false,
        },
    });
    assert.equal(selfFundedWithBudget.success, true, "NGO self-funded with budgetItems must pass submitProposalSchema");

    // 3. Community-funded + no budget items -> rejected
    const communityNoBudget = submitProposalSchema.safeParse({
        fundingType: ProposalFundingType.COMMUNITY_FUNDING,
        estimatedTeamSize: 4,
        estimatedDurationHours: 6,
        budgetItems: [],
        executionRoadmap: validRoadmap,
        ngoDetails: {
            requiresFunding: true,
            participationMode: "TEAM_ONLY",
            requiresCommunityChat: false,
        },
    });
    assert.equal(communityNoBudget.success, false, "Community funding with empty budgetItems must fail");
    assert.equal(communityNoBudget.error?.issues[0]?.message, "At least one budget item is required");

    // 4. Individual/non-NGO (no ngoDetails) + no budget items -> rejected
    const nonNgoNoBudget = submitProposalSchema.safeParse({
        estimatedTeamSize: 2,
        estimatedDurationHours: 4,
        budgetItems: [],
        executionRoadmap: validRoadmap,
    });
    assert.equal(nonNgoNoBudget.success, false, "Non-NGO without budgetItems must fail");
    assert.equal(nonNgoNoBudget.error?.issues[0]?.message, "At least one budget item is required");

    // 5. TEAM_ONLY normalizes empty/null expectedParticipants cleanly
    const teamOnlyNullParticipants = submitProposalSchema.safeParse({
        fundingType: ProposalFundingType.NGO_OWN_FUNDING,
        estimatedTeamSize: 3,
        estimatedDurationHours: 5,
        budgetItems: [],
        executionRoadmap: validRoadmap,
        ngoDetails: {
            requiresFunding: false,
            participationMode: "TEAM_ONLY",
            expectedParticipants: null,
            requiresCommunityChat: false,
        },
    });
    assert.equal(teamOnlyNullParticipants.success, true, "TEAM_ONLY must not fail when expectedParticipants is null");
    assert.equal(teamOnlyNullParticipants.data?.ngoDetails?.expectedParticipants, undefined);

    // 6. updateProposalSchema allows NGO self-funded empty budgetItems and rejects community-funded empty budgetItems
    const updateSelfFunded = updateProposalSchema.safeParse({
        fundingType: ProposalFundingType.NGO_OWN_FUNDING,
        budgetItems: [],
        ngoDetails: {
            requiresFunding: false,
            participationMode: "TEAM_ONLY",
            requiresCommunityChat: false,
        },
    });
    assert.equal(updateSelfFunded.success, true);

    const updateCommunityEmpty = updateProposalSchema.safeParse({
        fundingType: ProposalFundingType.COMMUNITY_FUNDING,
        budgetItems: [],
    });
    assert.equal(updateCommunityEmpty.success, false);
    assert.equal(updateCommunityEmpty.error?.issues[0]?.message, "At least one budget item is required");

    console.log("✔ Part A Zod Validator Unit Checks passed.");
}

async function runHttpTests() {
    console.log("=== Starting NGO Proposal Conditional Validation HTTP Tests ===");
    await runSchemaUnitChecks();

    const mongoUri = process.env.MONGO_URI;
    assert(mongoUri, "MONGO_URI must be provided in .env");

    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });
    await CategoryModel.init();
    await UserModel.init();
    await IssueModel.init();
    await ProposalModel.init();

    const jwtService = new JwtService();
    const createdCategoryIds: Types.ObjectId[] = [];
    const createdUserIds: Types.ObjectId[] = [];
    const createdIssueIds: Types.ObjectId[] = [];

    const ngoUserId = new Types.ObjectId();
    const ngoUser2Id = new Types.ObjectId();
    const individualUserId = new Types.ObjectId();
    createdUserIds.push(ngoUserId, ngoUser2Id, individualUserId);

    try {
        const category = await CategoryModel.create({
            name: `NgoPropTestCat_${Date.now()}`,
            description: "NGO proposal validation test category",
            isActive: true,
        });
        createdCategoryIds.push(category._id);

        await UserModel.create([
            {
                _id: ngoUserId,
                fullName: "Self Fund NGO 1",
                email: `ngo_val1_${Date.now()}@test.com`,
                password: "hashedpassword",
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
                activeMode: "SERVICE_PROVIDER" as const,
                isVerified: true,
                roles: [Role.USER, Role.SERVICE_PROVIDER],
                providerProfile: {
                    identity: { providerType: ProviderType.NGO, providerName: "Self Fund NGO 1", phone: "9000000001" },
                    workPreferences: { categoriesWillingToWork: [category._id.toString()] },
                    payoutDetails: { accountHolderName: "NGO 1", upiId: "ngo1@upi" },
                    status: { applicationStatus: ApplicationStatus.APPROVED, providerStatus: ProviderStatus.ACTIVE },
                },
            },
            {
                _id: ngoUser2Id,
                fullName: "Self Fund NGO 2",
                email: `ngo_val2_${Date.now()}@test.com`,
                password: "hashedpassword",
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
                activeMode: "SERVICE_PROVIDER" as const,
                isVerified: true,
                roles: [Role.USER, Role.SERVICE_PROVIDER],
                providerProfile: {
                    identity: { providerType: ProviderType.NGO, providerName: "Self Fund NGO 2", phone: "9000000002" },
                    workPreferences: { categoriesWillingToWork: [category._id.toString()] },
                    payoutDetails: { accountHolderName: "NGO 2", upiId: "ngo2@upi" },
                    status: { applicationStatus: ApplicationStatus.APPROVED, providerStatus: ProviderStatus.ACTIVE },
                },
            },
            {
                _id: individualUserId,
                fullName: "Individual Provider",
                email: `ind_val_${Date.now()}@test.com`,
                password: "hashedpassword",
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
                activeMode: "SERVICE_PROVIDER" as const,
                isVerified: true,
                roles: [Role.USER, Role.SERVICE_PROVIDER],
                providerProfile: {
                    identity: { providerType: ProviderType.INDIVIDUAL, providerName: "Ind Pro", phone: "9000000003" },
                    workPreferences: { categoriesWillingToWork: [category._id.toString()] },
                    payoutDetails: { accountHolderName: "Ind Pro", upiId: "ind@upi" },
                    status: { applicationStatus: ApplicationStatus.APPROVED, providerStatus: ProviderStatus.ACTIVE },
                },
            },
        ]);

        const issue = await IssueModel.create({
            createdBy: new Types.ObjectId(),
            title: "Verified Civic Park Cleanup",
            description: "Needs cleanup",
            category: category._id,
            visibility: IssueVisibility.PUBLIC,
            location: { address: "Park St", coordinates: { latitude: 9.93, longitude: 76.26 } },
            status: IssueStatus.VERIFIED,
            proposalOpenedAt: new Date(),
            proposalDeadlineAt: new Date(Date.now() + 5 * 86400000),
            proposalWindowStatus: ProposalWindowStatus.OPEN,
        });
        createdIssueIds.push(issue._id);

        const ngo1Token = jwtService.generateAccessToken(
            ngoUserId.toString(),
            [Role.USER, Role.SERVICE_PROVIDER],
            "SERVICE_PROVIDER"
        );
        const ngo2Token = jwtService.generateAccessToken(
            ngoUser2Id.toString(),
            [Role.USER, Role.SERVICE_PROVIDER],
            "SERVICE_PROVIDER"
        );
        const indToken = jwtService.generateAccessToken(
            individualUserId.toString(),
            [Role.USER, Role.SERVICE_PROVIDER],
            "SERVICE_PROVIDER"
        );

        const httpServer = http.createServer(app);
        await new Promise<void>((resolve) => httpServer.listen(0, "127.0.0.1", () => resolve()));
        const addr = httpServer.address();
        assert(addr && typeof addr === "object");
        const baseUrl = `http://127.0.0.1:${addr.port}`;
        const endpoint = `${baseUrl}/api/v1/provider/issues/${issue._id.toString()}/proposals`;
        const updateEndpoint = `${endpoint}/me`;

        try {
            console.log("\n--- Part B: End-to-End HTTP Validation & UseCase Checks ---");

            // 1. Self-Funded by NGO + no budget items + TEAM_ONLY -> 201 Created
            const res1 = await fetch(endpoint, {
                method: "POST",
                headers: { "Content-Type": "application/json", Cookie: `accessToken=${ngo1Token}` },
                body: JSON.stringify({
                    fundingType: ProposalFundingType.NGO_OWN_FUNDING,
                    estimatedTeamSize: 5,
                    estimatedDurationHours: 6,
                    budgetItems: [],
                    executionRoadmap: validRoadmap,
                    ngoDetails: {
                        requiresFunding: false,
                        participationMode: "TEAM_ONLY",
                        requiresCommunityChat: false,
                    },
                }),
            });
            assert.equal(res1.status, HttpStatusCode.CREATED);
            const body1 = (await res1.json()) as {
                success: boolean;
                proposal: { fundingType: string; budgetItems: unknown[]; totalBudgetPaise: number; ngoDetails: Record<string, unknown> };
            };
            assert.equal(body1.success, true);
            assert.equal(body1.proposal.fundingType, ProposalFundingType.NGO_OWN_FUNDING);
            assert.equal(body1.proposal.budgetItems.length, 0);
            assert.equal(body1.proposal.totalBudgetPaise, 0);
            assert.equal(body1.proposal.ngoDetails.participationMode, "TEAM_ONLY");

            // Update existing NGO proposal keeping NGO_OWN_FUNDING + budgetItems: [] -> 200 OK
            const updateRes = await fetch(updateEndpoint, {
                method: "PUT",
                headers: { "Content-Type": "application/json", Cookie: `accessToken=${ngo1Token}` },
                body: JSON.stringify({
                    fundingType: ProposalFundingType.NGO_OWN_FUNDING,
                    estimatedTeamSize: 6,
                    estimatedDurationHours: 6,
                    budgetItems: [],
                    executionRoadmap: validRoadmap,
                    ngoDetails: {
                        requiresFunding: false,
                        participationMode: "TEAM_ONLY",
                        requiresCommunityChat: false,
                    },
                }),
            });
            assert.equal(updateRes.status, HttpStatusCode.OK);

            // 2. Self-Funded by NGO + budget items provided -> 201 Created
            const res2 = await fetch(endpoint, {
                method: "POST",
                headers: { "Content-Type": "application/json", Cookie: `accessToken=${ngo2Token}` },
                body: JSON.stringify({
                    fundingType: ProposalFundingType.NGO_OWN_FUNDING,
                    estimatedTeamSize: 4,
                    estimatedDurationHours: 4,
                    budgetItems: [{ heading: "Optional Supplies", amountRupees: 500, amountPaise: 50000 }],
                    executionRoadmap: validRoadmap,
                    ngoDetails: {
                        requiresFunding: false,
                        participationMode: "TEAM_ONLY",
                        requiresCommunityChat: true,
                    },
                }),
            });
            assert.equal(res2.status, HttpStatusCode.CREATED);

            // 3. Community-funded (even if non-NGO tries requiresFunding: false spoof!) + no budget items -> 400
            const res3 = await fetch(endpoint, {
                method: "POST",
                headers: { "Content-Type": "application/json", Cookie: `accessToken=${indToken}` },
                body: JSON.stringify({
                    fundingType: ProposalFundingType.NGO_OWN_FUNDING,
                    estimatedTeamSize: 2,
                    estimatedDurationHours: 4,
                    budgetItems: [],
                    executionRoadmap: validRoadmap,
                }),
            });
            assert.equal(res3.status, HttpStatusCode.BAD_REQUEST);
            const body3 = (await res3.json()) as { message: string };
            assert.equal(body3.message, "At least one budget item is required");

            // 4. Community-funded + valid budget items -> 201 Created
            const res4 = await fetch(endpoint, {
                method: "POST",
                headers: { "Content-Type": "application/json", Cookie: `accessToken=${indToken}` },
                body: JSON.stringify({
                    fundingType: ProposalFundingType.COMMUNITY_FUNDING,
                    estimatedTeamSize: 2,
                    estimatedDurationHours: 4,
                    budgetItems: [{ heading: "Tools", amountRupees: 1200, amountPaise: 120000 }],
                    executionRoadmap: validRoadmap,
                }),
            });
            assert.equal(res4.status, HttpStatusCode.CREATED);

            // 5. TEAM_ONLY with missing genuinely required field (empty executionRoadmap) -> 400
            const res5 = await fetch(updateEndpoint, {
                method: "PUT",
                headers: { "Content-Type": "application/json", Cookie: `accessToken=${ngo1Token}` },
                body: JSON.stringify({
                    fundingType: ProposalFundingType.NGO_OWN_FUNDING,
                    budgetItems: [],
                    executionRoadmap: [],
                    ngoDetails: {
                        requiresFunding: false,
                        participationMode: "TEAM_ONLY",
                        requiresCommunityChat: false,
                    },
                }),
            });
            assert.equal(res5.status, HttpStatusCode.BAD_REQUEST);

            // 6. OPEN_COMMUNITY without expectedParticipants -> 400
            const res6 = await fetch(updateEndpoint, {
                method: "PUT",
                headers: { "Content-Type": "application/json", Cookie: `accessToken=${ngo1Token}` },
                body: JSON.stringify({
                    fundingType: ProposalFundingType.NGO_OWN_FUNDING,
                    budgetItems: [],
                    executionRoadmap: validRoadmap,
                    ngoDetails: {
                        requiresFunding: false,
                        participationMode: "OPEN_COMMUNITY",
                        requiresCommunityChat: true,
                    },
                }),
            });
            assert.equal(res6.status, HttpStatusCode.BAD_REQUEST);

            console.log("✔ Part B End-to-End HTTP Validation & UseCase Checks passed.");
        } finally {
            await new Promise<void>((resolve) => httpServer.close(() => resolve()));
        }

        console.log("\n>>> ALL NGO PROPOSAL CONDITIONAL VALIDATION TESTS PASSED! <<<\n");
    } finally {
        if (createdIssueIds.length > 0) {
            await ProposalModel.deleteMany({ issueId: { $in: createdIssueIds } });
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

runHttpTests().catch((err) => {
    console.error("Test execution failed:", err);
    process.exit(1);
});
