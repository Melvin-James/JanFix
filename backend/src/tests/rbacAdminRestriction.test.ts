import assert from "node:assert/strict";
import http from "node:http";
import path from "node:path";
import dotenv from "dotenv";
import mongoose, { Types } from "mongoose";
import type Stripe from "stripe";

dotenv.config({ path: path.resolve(process.cwd(), "backend/.env") });
dotenv.config();

import app from "../app.ts";
import { Role } from "../domain/enums/Role.ts";
import { AccountStatus } from "../domain/enums/AccountStatus.ts";
import { AuthProvider } from "../domain/enums/AuthProvider.ts";
import { IssueStatus } from "../domain/enums/IssueStatus.ts";
import { IssueVisibility } from "../domain/enums/IssueVisibility.ts";
import { ProposalFundingType } from "../domain/enums/ProposalFundingType.ts";
import { DonationStatus } from "../domain/enums/DonationStatus.ts";
import { PaymentProvider } from "../domain/enums/PaymentProvider.ts";
import { HttpStatusCode } from "../shared/enums/HttpStatusCode.ts";
import ApiError from "../shared/utils/apiError.ts";

import { UserModel } from "../infrastructure/models/UserModel.ts";
import { CategoryModel } from "../infrastructure/models/CategoryModel.ts";
import { IssueModel } from "../infrastructure/models/IssueModel.ts";
import { DonationModel } from "../infrastructure/models/DonationModel.ts";

import { UserRepository } from "../infrastructure/repositories/UserRepository.ts";
import { CategoryRepository } from "../infrastructure/repositories/CategoryRepository.ts";
import { IssueRepository } from "../infrastructure/repositories/IssueRepository.ts";
import { DonationRepository } from "../infrastructure/repositories/DonationRepository.ts";
import { ProposalRepository } from "../infrastructure/repositories/ProposalRepository.ts";
import { CommunityActivityRegistrationRepository } from "../infrastructure/repositories/CommunityActivityRegistrationRepository.ts";
import { CommunityChatRoomRepository } from "../infrastructure/repositories/CommunityChatRoomRepository.ts";

import JwtService from "../infrastructure/services/JwtService.ts";
import { StripeService, type CreatePaymentIntentParams } from "../infrastructure/services/StripeService.ts";
import { CreateIssueUseCase } from "../application/use-cases/issue/CreateIssueUseCase.ts";
import { CreateDonationPaymentIntentUseCase } from "../application/use-cases/donation/CreateDonationPaymentIntentUseCase.ts";
import { AuthorizeCommunityChatAccessUseCase } from "../application/use-cases/chat/AuthorizeCommunityChatAccessUseCase.ts";
import { resolveSafeTestMongoUri } from "./helpers/janFixFundsTestHelper.ts";

const mockStorageService = {
    upload: async () => ({} as never),
    getPresignedUrl: async (key: string) => `https://s3/mock-view/${key}`,
    delete: async () => {},
};

class MockStripeService extends StripeService {
    override async createPaymentIntent(params: CreatePaymentIntentParams): Promise<Stripe.PaymentIntent> {
        const id = `pi_rbac_${Date.now()}`;
        return {
            id,
            object: "payment_intent",
            amount: params.amountPaise,
            currency: params.currency || "inr",
            status: "requires_payment_method",
            client_secret: `${id}_secret`,
            metadata: params.metadata,
        } as unknown as Stripe.PaymentIntent;
    }

    override async retrievePaymentIntent(paymentIntentId: string): Promise<Stripe.PaymentIntent> {
        return {
            id: paymentIntentId,
            object: "payment_intent",
            amount: 50000,
            currency: "inr",
            status: "requires_payment_method",
            client_secret: `${paymentIntentId}_secret`,
            metadata: {},
        } as unknown as Stripe.PaymentIntent;
    }

    override async cancelPaymentIntent(paymentIntentId: string): Promise<Stripe.PaymentIntent> {
        return {
            id: paymentIntentId,
            object: "payment_intent",
            status: "canceled",
        } as unknown as Stripe.PaymentIntent;
    }
}

async function runTests() {
    console.log("=== Starting RBAC Admin Isolation & User-Only Route Tests ===");

    const mongoUri = resolveSafeTestMongoUri();
    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });
    console.log("Connected to MongoDB.");

    const createdUserIds: Types.ObjectId[] = [];
    const createdCategoryIds: Types.ObjectId[] = [];
    const createdIssueIds: Types.ObjectId[] = [];
    const createdDonationIds: Types.ObjectId[] = [];

    const httpServer = http.createServer(app);
    await new Promise<void>((resolve) => httpServer.listen(0, "127.0.0.1", () => resolve()));
    const address = httpServer.address();
    assert(address && typeof address !== "string");
    const baseUrl = `http://127.0.0.1:${address.port}`;

    try {
        const categoryId = new Types.ObjectId();
        createdCategoryIds.push(categoryId);
        await CategoryModel.create({
            _id: categoryId,
            name: `RBAC Test Category ${Date.now()}`,
            description: "Category for RBAC regression test",
            isActive: true,
        });

        const citizenId = new Types.ObjectId();
        const adminOnlyId = new Types.ObjectId();
        const dualRoleAdminId = new Types.ObjectId();
        createdUserIds.push(citizenId, adminOnlyId, dualRoleAdminId);

        const suffix = Date.now();
        await UserModel.insertMany([
            {
                _id: citizenId,
                fullName: "Citizen RBAC User",
                email: `citizen_rbac_${suffix}@test.com`,
                password: "hashedpassword123",
                roles: [Role.USER],
                activeMode: "USER",
                isVerified: true,
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
            },
            {
                _id: adminOnlyId,
                fullName: "Admin Only Account",
                email: `admin_only_rbac_${suffix}@test.com`,
                password: "hashedpassword123",
                roles: [Role.ADMIN],
                activeMode: "USER",
                isVerified: true,
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
            },
            {
                _id: dualRoleAdminId,
                fullName: "Dual Role Admin Account",
                email: `admin_dual_rbac_${suffix}@test.com`,
                password: "hashedpassword123",
                roles: [Role.USER, Role.ADMIN],
                activeMode: "USER",
                isVerified: true,
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
            },
        ]);

        const issueId = new Types.ObjectId();
        const proposalId = new Types.ObjectId();
        createdIssueIds.push(issueId);

        await IssueModel.create({
            _id: issueId,
            createdBy: citizenId,
            title: "Fundraising Civic Drain Repair",
            description: "Public issue for RBAC verification",
            category: categoryId,
            visibility: IssueVisibility.PUBLIC,
            status: IssueStatus.FUNDRAISING,
            location: {
                address: "MG Road, Kochi",
                coordinates: { latitude: 9.97, longitude: 76.28 },
            },
            selectedProposalId: proposalId,
            proposalSelectedAt: new Date(),
            fundingSnapshot: {
                fundingType: ProposalFundingType.COMMUNITY_FUNDING,
                providerBudgetPaise: 500000,
                platformFeeRatePercent: 5,
                platformFeePaise: 25000,
                fundingTargetPaise: 525000,
                amountRaisedPaise: 0,
                selectedProposalId: proposalId,
                selectedAt: new Date(),
            },
        });

        const donationId = new Types.ObjectId();
        createdDonationIds.push(donationId);
        await DonationModel.create({
            _id: donationId,
            issueId,
            userId: citizenId,
            donorName: "Citizen RBAC User",
            donorEmail: `citizen_rbac_${suffix}@test.com`,
            amountPaise: 50000,
            currency: "INR",
            paymentProvider: PaymentProvider.STRIPE,
            stripePaymentIntentId: `pi_existing_rbac_${suffix}`,
            status: DonationStatus.PENDING,
        });

        const jwtService = new JwtService();
        const citizenToken = jwtService.generateAccessToken(citizenId.toString(), [Role.USER], "USER");
        const adminOnlyToken = jwtService.generateAccessToken(adminOnlyId.toString(), [Role.ADMIN], "USER");
        const dualRoleAdminToken = jwtService.generateAccessToken(
            dualRoleAdminId.toString(),
            [Role.USER, Role.ADMIN],
            "USER"
        );

        const requestAs = (token: string | null, method: string, endpoint: string, body?: unknown) =>
            fetch(`${baseUrl}${endpoint}`, {
                method,
                headers: {
                    ...(token ? { Cookie: `accessToken=${token}` } : {}),
                    ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
                },
                ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
            });

        // 1. Unauthenticated requests reject with 401
        for (const [method, endpoint] of [
            ["POST", "/api/v1/issues"],
            ["POST", "/api/v1/donations/create-intent"],
            ["GET", `/api/v1/donations/${donationId.toString()}/status`],
            ["GET", "/api/v1/admin/dashboard"],
        ] as const) {
            const res = await requestAs(null, method, endpoint);
            assert.equal(res.status, HttpStatusCode.UNAUTHORIZED, `Expected 401 on ${method} ${endpoint}`);
        }
        console.log("✔ Scenario 1 Passed: Unauthenticated requests return 401.");

        // 2. Admin (both [ADMIN] and [USER, ADMIN]) rejected with 403 on ALL User-only endpoints
        const validIssuePayload = {
            title: "Blocked Admin Issue Report",
            description: "Admin must not report issues",
            categoryId: categoryId.toString(),
            visibility: IssueVisibility.PUBLIC,
            images: [
                {
                    key: "issues/images/sample.jpg",
                    url: "https://s3.example.com/issues/images/sample.jpg",
                    originalName: "sample.jpg",
                    mimeType: "image/jpeg",
                    size: 1024,
                },
            ],
            location: {
                address: "Banerjee Road, Kochi",
                coordinates: { latitude: 9.98, longitude: 76.29 },
            },
        };

        const blockedUserOnlyRequests: Array<[string, string, unknown?]> = [
            ["POST", "/api/v1/issues", validIssuePayload],
            ["GET", "/api/v1/issues"],
            ["GET", "/api/v1/issues/my-reports"],
            ["GET", "/api/v1/issues/public-map"],
            ["GET", "/api/v1/issues/public-stats"],
            ["GET", "/api/v1/issues/community-activities"],
            ["POST", `/api/v1/issues/${issueId.toString()}/upvote`],
            ["DELETE", `/api/v1/issues/${issueId.toString()}/upvote`],
            ["GET", `/api/v1/issues/${issueId.toString()}/upvote`],
            ["POST", `/api/v1/issues/${issueId.toString()}/comments`, { body: "Admin comment" }],
            ["POST", `/api/v1/issues/${issueId.toString()}/community-activity/register`],
            ["GET", `/api/v1/issues/${issueId.toString()}/community-activity/status`],
            ["POST", "/api/v1/donations/create-intent", { issueId: issueId.toString(), amountPaise: 50000 }],
            ["GET", `/api/v1/donations/${donationId.toString()}/status`],
            ["POST", `/api/v1/donations/${donationId.toString()}/retry`],
            ["GET", `/api/v1/community-activities/${issueId.toString()}/chat`],
            ["GET", `/api/v1/community-activities/${issueId.toString()}/messages`],
            ["GET", `/api/v1/private-issues/${issueId.toString()}/users/search?q=test`],
            ["GET", `/api/v1/private-issues/${issueId.toString()}/members`],
            ["POST", `/api/v1/private-issues/${issueId.toString()}/members`, { memberIds: [] }],
            ["POST", "/api/v1/provider/onboarding/submit", {}],
            ["POST", "/api/v1/provider/onboarding/resubmit", {}],
            ["GET", "/api/v1/provider/profile"],
            ["POST", "/api/v1/auth/switch-mode", { targetMode: "USER" }],
        ];

        for (const [label, token] of [
            ["Admin [ADMIN]", adminOnlyToken],
            ["Dual-role Admin [USER, ADMIN]", dualRoleAdminToken],
        ] as const) {
            for (const [method, endpoint, body] of blockedUserOnlyRequests) {
                const res = await requestAs(token, method, endpoint, body);
                assert.equal(
                    res.status,
                    HttpStatusCode.FORBIDDEN,
                    `${label} should get 403 on ${method} ${endpoint}, got ${res.status}`
                );
            }
        }
        console.log("✔ Scenario 2 Passed: Admin & dual-role Admin receive 403 on all User-only APIs.");

        // 3. Regular Citizen User retains access to User-only APIs and is blocked from /admin
        const reportRes = await requestAs(citizenToken, "POST", "/api/v1/issues", validIssuePayload);
        assert.equal(reportRes.status, HttpStatusCode.CREATED);
        const reportBody = (await reportRes.json()) as { issue?: { id?: string } };
        if (reportBody.issue?.id) {
            createdIssueIds.push(new Types.ObjectId(reportBody.issue.id));
        }

        const myIssuesRes = await requestAs(citizenToken, "GET", "/api/v1/issues/my-reports");
        assert.equal(myIssuesRes.status, HttpStatusCode.OK);

        const donationStatusRes = await requestAs(
            citizenToken,
            "GET",
            `/api/v1/donations/${donationId.toString()}/status`
        );
        assert.equal(donationStatusRes.status, HttpStatusCode.OK);

        // Validation 400 confirms citizen passes RBAC/mode middlewares before payload validation
        const citizenDonateMiddlewareRes = await requestAs(
            citizenToken,
            "POST",
            "/api/v1/donations/create-intent",
            { issueId: issueId.toString(), amountPaise: 10 }
        );
        assert.equal(citizenDonateMiddlewareRes.status, HttpStatusCode.BAD_REQUEST);

        const userOnAdminRes = await requestAs(citizenToken, "GET", "/api/v1/admin/dashboard");
        assert.equal(userOnAdminRes.status, HttpStatusCode.FORBIDDEN);
        console.log("✔ Scenario 3 Passed: Regular Citizen retains User APIs and is rejected on /admin.");

        // 4. Admin keeps access to Admin endpoints & legitimate shared read endpoints
        for (const token of [adminOnlyToken, dualRoleAdminToken]) {
            const dashRes = await requestAs(token, "GET", "/api/v1/admin/dashboard");
            assert.equal(dashRes.status, HttpStatusCode.OK);

            const categoriesRes = await requestAs(token, "GET", "/api/v1/issues/categories");
            assert.equal(categoriesRes.status, HttpStatusCode.OK);

            const issueDetailRes = await requestAs(token, "GET", `/api/v1/issues/${issueId.toString()}`);
            assert.equal(issueDetailRes.status, HttpStatusCode.OK);

            const commentsRes = await requestAs(token, "GET", `/api/v1/issues/${issueId.toString()}/comments`);
            assert.equal(commentsRes.status, HttpStatusCode.OK);
        }
        console.log("✔ Scenario 4 Passed: Admin retains /admin dashboard and moderation review reads.");

        // 5. Direct use-case defense-in-depth checks (bypassing Express routes)
        const userRepository = new UserRepository();
        const categoryRepository = new CategoryRepository();
        const issueRepository = new IssueRepository();
        const donationRepository = new DonationRepository();
        const proposalRepository = new ProposalRepository();
        const registrationRepository = new CommunityActivityRegistrationRepository();
        const chatRoomRepository = new CommunityChatRoomRepository();

        const createIssueUseCase = new CreateIssueUseCase(
            issueRepository,
            categoryRepository,
            userRepository,
            mockStorageService
        );
        const createDonationUseCase = new CreateDonationPaymentIntentUseCase(
            issueRepository,
            userRepository,
            donationRepository,
            new MockStripeService()
        );
        const authorizeChatUseCase = new AuthorizeCommunityChatAccessUseCase(
            userRepository,
            issueRepository,
            proposalRepository,
            registrationRepository,
            chatRoomRepository
        );

        for (const adminActorId of [adminOnlyId.toString(), dualRoleAdminId.toString()]) {
            await assert.rejects(
                () =>
                    createIssueUseCase.execute({
                        ...validIssuePayload,
                        createdBy: adminActorId,
                    }),
                (err: unknown) => err instanceof ApiError && err.statusCode === HttpStatusCode.FORBIDDEN
            );

            await assert.rejects(
                () =>
                    createDonationUseCase.execute(adminActorId, {
                        issueId: issueId.toString(),
                        amountPaise: 50000,
                    }),
                (err: unknown) => err instanceof ApiError && err.statusCode === HttpStatusCode.FORBIDDEN
            );

            await assert.rejects(
                () => authorizeChatUseCase.execute(issueId.toString(), adminActorId, "JOIN_ROOM"),
                (err: unknown) => err instanceof ApiError && err.statusCode === HttpStatusCode.FORBIDDEN
            );
        }

        const citizenDonationResult = await createDonationUseCase.execute(citizenId.toString(), {
            issueId: issueId.toString(),
            amountPaise: 50000,
        });
        createdDonationIds.push(new Types.ObjectId(citizenDonationResult.donationId));
        assert.equal(citizenDonationResult.amountPaise, 50000);
        console.log("✔ Scenario 5 Passed: Use cases enforce Admin exclusion & allow Citizen donations.");
    } finally {
        await Promise.all([
            DonationModel.deleteMany({ _id: { $in: createdDonationIds } }),
            IssueModel.deleteMany({
                $or: [
                    { _id: { $in: createdIssueIds } },
                    { createdBy: { $in: createdUserIds } },
                ],
            }),
            UserModel.deleteMany({ _id: { $in: createdUserIds } }),
            CategoryModel.deleteMany({ _id: { $in: createdCategoryIds } }),
        ]);
        await new Promise<void>((resolve) => httpServer.close(() => resolve()));
        await mongoose.disconnect();
        console.log("Cleaned up test documents and closed server/DB.");
    }

    console.log("=== ALL RBAC ADMIN RESTRICTION TESTS PASSED SUCCESSFULLY ===");
}

runTests().catch((err) => {
    console.error("RBAC Admin Restriction Test Failed:", err);
    process.exit(1);
});
