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
import { IssueModel } from "../infrastructure/models/IssueModel.ts";
import { CategoryModel } from "../infrastructure/models/CategoryModel.ts";
import { UserModel } from "../infrastructure/models/UserModel.ts";
import { PrivateIssueMemberModel } from "../infrastructure/models/PrivateIssueMemberModel.ts";
import { IssueRepository } from "../infrastructure/repositories/IssueRepository.ts";
import { PrivateIssueMemberRepository } from "../infrastructure/repositories/PrivateIssueMemberRepository.ts";
import { GetFeedIssuesUseCase } from "../application/use-cases/issue/GetFeedIssuesUseCase.ts";
import { GetIssueByIdUseCase } from "../application/use-cases/issue/GetIssueByIdUseCase.ts";
import { GetPublicMapIssuesUseCase } from "../application/use-cases/issue/GetPublicMapIssuesUseCase.ts";
import { GetPublicStatsUseCase } from "../application/use-cases/issue/GetPublicStatsUseCase.ts";
import type {
    IPublicIssueRepository,
    PublicMapQueryFilters,
    PublicMapRawRecord,
} from "../domain/interface/IPublicIssueRepository.ts";
import type { IStorageService } from "../application/services/IStorageService.ts";
import JwtService from "../infrastructure/services/JwtService.ts";
import { HttpStatusCode } from "../shared/enums/HttpStatusCode.ts";
import ApiError from "../shared/utils/apiError.ts";

const mockStorageService: IStorageService = {
    upload: async () => ({} as never),
    getPresignedUrl: async (key: string) => `https://s3/mock/${key}`,
    delete: async () => {},
};

async function runUnitChecks() {
    console.log("\n--- Part A: Unit checks for PublicMapIssueMapper & UseCases ---");
    const validCatId = new Types.ObjectId().toString();
    const rawRecords: PublicMapRawRecord[] = [
        {
            id: "pub-1",
            title: "Broken Water Main",
            categoryId: validCatId,
            categoryName: "Water",
            visibility: IssueVisibility.PUBLIC,
            status: IssueStatus.REPORTED,
            coordinates: { latitude: 9.9312, longitude: 76.2673 },
            locality: "Fort Kochi",
            city: "Kochi",
            isCommunityIssue: false,
            createdAt: new Date("2026-06-01T10:00:00.000Z"),
        },
        {
            id: "priv-1",
            title: "Private Issue Should Never Leak",
            categoryId: validCatId,
            categoryName: "Water",
            visibility: IssueVisibility.PRIVATE,
            status: IssueStatus.VERIFIED,
            coordinates: { latitude: 9.94, longitude: 76.27 },
            isCommunityIssue: false,
        },
        {
            id: "rej-1",
            title: "Rejected Issue Should Never Leak",
            categoryId: validCatId,
            categoryName: "Water",
            visibility: IssueVisibility.PUBLIC,
            status: IssueStatus.REJECTED,
            coordinates: { latitude: 9.95, longitude: 76.28 },
            isCommunityIssue: false,
        },
        {
            id: "bad-coords-zero",
            title: "Zero Coords Excluded",
            categoryId: validCatId,
            categoryName: "Water",
            visibility: IssueVisibility.PUBLIC,
            status: IssueStatus.VERIFIED,
            coordinates: { latitude: 0, longitude: 0 },
            isCommunityIssue: false,
        },
        {
            id: "bad-coords-nan",
            title: "NaN Coords Excluded",
            categoryId: validCatId,
            categoryName: "Water",
            visibility: IssueVisibility.PUBLIC,
            status: IssueStatus.VERIFIED,
            coordinates: { latitude: Number.NaN, longitude: 76.27 },
            isCommunityIssue: false,
        },
    ];

    const mockRepo: IPublicIssueRepository = {
        async findPublicMapIssues(_filters?: PublicMapQueryFilters) {
            return {
                records: rawRecords,
                totalMatching: 1,
                summary: { total: 1, reported: 1, verified: 0, inProgress: 0, resolved: 0 },
            };
        },
        async getPublicIssueStats() {
            return {
                publicIssuesReported: 1,
                reportedCount: 1,
                verifiedCount: 0,
                inProgressCount: 0,
                resolvedCount: 0,
                communityActivitiesCount: 0,
                mappableIssuesCount: 1,
            };
        },
    };

    const mapUseCase = new GetPublicMapIssuesUseCase(mockRepo);
    const mapResult = await mapUseCase.execute();
    assert.equal(mapResult.issues.length, 1, "Only 1 valid PUBLIC non-rejected issue should survive mapping");
    assert.equal(mapResult.issues[0]?.id, "pub-1");
    assert.equal("createdBy" in (mapResult.issues[0] as unknown as Record<string, unknown>), false);
    assert.equal("reporterName" in (mapResult.issues[0] as unknown as Record<string, unknown>), false);
    assert.equal("address" in (mapResult.issues[0]?.location as unknown as Record<string, unknown>), false);

    const statsUseCase = new GetPublicStatsUseCase(mockRepo);
    const statsResult = await statsUseCase.execute();
    assert.equal(statsResult.publicIssuesReported, 1);
    console.log("✔ Part A Unit checks passed.");
}

async function runTests() {
    console.log("=== Starting Public Map & Public Stats Authorization Tests ===");
    await runUnitChecks();

    const mongoUri = process.env.MONGO_URI;
    assert(mongoUri, "MONGO_URI must be provided in .env");

    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });
    await IssueModel.init();
    await CategoryModel.init();
    await UserModel.init();
    await PrivateIssueMemberModel.init();

    const jwtService = new JwtService();
    const issueRepository = new IssueRepository();
    const memberRepository = new PrivateIssueMemberRepository();
    const getFeedIssuesUseCase = new GetFeedIssuesUseCase(issueRepository, mockStorageService);
    const getIssueByIdUseCase = new GetIssueByIdUseCase(
        issueRepository,
        mockStorageService,
        undefined,
        undefined,
        memberRepository
    );

    const createdCategoryIds: Types.ObjectId[] = [];
    const createdUserIds: Types.ObjectId[] = [];
    const createdIssueIds: Types.ObjectId[] = [];

    const citizenId = new Types.ObjectId();
    const memberUserId = new Types.ObjectId();
    const outsiderId = new Types.ObjectId();
    const providerUserId = new Types.ObjectId();
    createdUserIds.push(citizenId, memberUserId, outsiderId, providerUserId);

    try {
        const category = await CategoryModel.create({
            name: `MapTestCat_${Date.now()}`,
            description: "Public map test category",
            isActive: true,
        });
        const otherCategory = await CategoryModel.create({
            name: `MapTestOtherCat_${Date.now()}`,
            description: "Other map test category",
            isActive: true,
        });
        createdCategoryIds.push(category._id, otherCategory._id);

        await UserModel.create([
            {
                _id: citizenId,
                fullName: "Secret Reporter Identity",
                email: `citizen_map_${Date.now()}@test.com`,
                phoneNumber: "9998887776",
                password: "hashedpassword",
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
                activeMode: "USER" as const,
                isVerified: true,
                roles: [Role.USER],
            },
            {
                _id: memberUserId,
                fullName: "Private Member Identity",
                email: `member_map_${Date.now()}@test.com`,
                password: "hashedpassword",
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
                activeMode: "USER" as const,
                isVerified: true,
                roles: [Role.USER],
            },
            {
                _id: outsiderId,
                fullName: "Outsider Citizen",
                email: `outsider_map_${Date.now()}@test.com`,
                password: "hashedpassword",
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
                activeMode: "USER" as const,
                isVerified: true,
                roles: [Role.USER],
            },
            {
                _id: providerUserId,
                fullName: "Provider Mode User",
                email: `provider_map_${Date.now()}@test.com`,
                password: "hashedpassword",
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
                activeMode: "SERVICE_PROVIDER" as const,
                isVerified: true,
                roles: [Role.USER, Role.SERVICE_PROVIDER],
                providerProfile: {
                    identity: { providerType: ProviderType.INDIVIDUAL, providerName: "Map Pro" },
                    status: {
                        applicationStatus: ApplicationStatus.APPROVED,
                        providerStatus: ProviderStatus.ACTIVE,
                    },
                },
            },
        ]);

        const citizenToken = jwtService.generateAccessToken(citizenId.toString(), [Role.USER], "USER");
        const memberToken = jwtService.generateAccessToken(memberUserId.toString(), [Role.USER], "USER");
        const providerToken = jwtService.generateAccessToken(
            providerUserId.toString(),
            [Role.USER, Role.SERVICE_PROVIDER],
            "SERVICE_PROVIDER"
        );

        const httpServer = http.createServer(app);
        await new Promise<void>((resolve) => httpServer.listen(0, "127.0.0.1", () => resolve()));
        const addr = httpServer.address();
        assert(addr && typeof addr === "object", "Server address must resolve");
        const baseUrl = `http://127.0.0.1:${addr.port}`;

        try {
            // 1. Auth & Mode Checks
            console.log("\n--- Part B: HTTP Auth & Active-Mode checks ---");
            const unauthMap = await fetch(`${baseUrl}/api/v1/issues/public-map`);
            assert.equal(unauthMap.status, HttpStatusCode.UNAUTHORIZED);
            const unauthStats = await fetch(`${baseUrl}/api/v1/issues/public-stats`);
            assert.equal(unauthStats.status, HttpStatusCode.UNAUTHORIZED);

            const provMap = await fetch(`${baseUrl}/api/v1/issues/public-map`, {
                headers: { Cookie: `accessToken=${providerToken}` },
            });
            assert.equal(provMap.status, HttpStatusCode.FORBIDDEN);
            const provStats = await fetch(`${baseUrl}/api/v1/issues/public-stats`, {
                headers: { Cookie: `accessToken=${providerToken}` },
            });
            assert.equal(provStats.status, HttpStatusCode.FORBIDDEN);
            console.log("✔ Unauthenticated (401) and SERVICE_PROVIDER mode (403) enforced.");

            // Baseline public stats before creating test issues
            const baselineRes = await fetch(`${baseUrl}/api/v1/issues/public-stats`, {
                headers: { Cookie: `accessToken=${citizenToken}` },
            });
            assert.equal(baselineRes.status, HttpStatusCode.OK);
            const baselineJson = (await baselineRes.json()) as {
                success: boolean;
                stats: Record<string, number>;
            };
            const baselineStats = baselineJson.stats;

            // 2. Insert diverse test issues
            const pubReported = await IssueModel.create({
                createdBy: citizenId,
                title: "MapTest Public Reported Pothole",
                description: "SECRET_DESCRIPTION_SHOULD_NOT_APPEAR_ON_MAP",
                category: category._id,
                visibility: IssueVisibility.PUBLIC,
                status: IssueStatus.REPORTED,
                location: {
                    address: "SECRET_FULL_STREET_ADDRESS_42",
                    locality: "Ernakulam South",
                    city: "Kochi",
                    postalCode: "682016",
                    coordinates: { latitude: 9.9658, longitude: 76.2913 },
                },
            });

            const pubFundraisingCommunity = await IssueModel.create({
                createdBy: citizenId,
                title: "MapTest Public Fundraising Community Drive",
                description: "Community canal cleanup",
                category: category._id,
                visibility: IssueVisibility.PUBLIC,
                status: IssueStatus.FUNDRAISING,
                isCommunityIssue: true,
                location: {
                    address: "Canal Road 10",
                    locality: "Fort Kochi",
                    city: "Kochi",
                    coordinates: { latitude: 9.9659, longitude: 76.2421 },
                },
            });

            const pubPlanned = await IssueModel.create({
                createdBy: citizenId,
                title: "MapTest Public Planned Drainage",
                description: "Planned culvert work",
                category: otherCategory._id,
                visibility: IssueVisibility.PUBLIC,
                status: IssueStatus.PLANNED,
                location: {
                    address: "Drainage Lane 9",
                    locality: "Edappally",
                    city: "Kochi",
                    coordinates: { latitude: 10.0261, longitude: 76.3125 },
                },
            });

            const pubResolved = await IssueModel.create({
                createdBy: citizenId,
                title: "MapTest Public Resolved Lamp",
                description: "Streetlight replaced",
                category: category._id,
                visibility: IssueVisibility.PUBLIC,
                status: IssueStatus.RESOLVED,
                location: {
                    address: "Park Ave",
                    locality: "Panampilly Nagar",
                    city: "Kochi",
                    coordinates: { latitude: 9.9587, longitude: 76.2981 },
                },
            });

            const pubRejected = await IssueModel.create({
                createdBy: citizenId,
                title: "MapTest Public Rejected Spam",
                description: "Invalid submission",
                category: category._id,
                visibility: IssueVisibility.PUBLIC,
                status: IssueStatus.REJECTED,
                rejectionReason: "INTERNAL_MODERATION_REJECTION_NOTE",
                location: {
                    address: "Rejected St",
                    locality: "Kaloor",
                    city: "Kochi",
                    coordinates: { latitude: 9.995, longitude: 76.29 },
                },
            });

            const privReported = await IssueModel.create({
                createdBy: citizenId,
                title: "SECRET_PRIVATE_REPORTED_TITLE",
                description: "Private pre-approval issue",
                category: category._id,
                visibility: IssueVisibility.PRIVATE,
                status: IssueStatus.REPORTED,
                location: {
                    address: "Private Residence 1",
                    locality: "Vyttila",
                    city: "Kochi",
                    coordinates: { latitude: 9.9679, longitude: 76.3183 },
                },
            });

            const privVerifiedMember = await IssueModel.create({
                createdBy: citizenId,
                title: "SECRET_PRIVATE_VERIFIED_MEMBER_TITLE",
                description: "Private verified community issue",
                category: category._id,
                visibility: IssueVisibility.PRIVATE,
                status: IssueStatus.VERIFIED,
                isCommunityIssue: true,
                location: {
                    address: "Private Villa 2",
                    locality: "Kakkanad",
                    city: "Kochi",
                    coordinates: { latitude: 10.0159, longitude: 76.3419 },
                },
            });

            await PrivateIssueMemberModel.create({
                issueId: privVerifiedMember._id,
                userId: memberUserId,
                addedBy: citizenId,
            });

            const pubZeroCoords = await IssueModel.create({
                createdBy: citizenId,
                title: "MapTest Public Zero Coords",
                description: "Zero coordinate sentinel",
                category: category._id,
                visibility: IssueVisibility.PUBLIC,
                status: IssueStatus.VERIFIED,
                location: {
                    address: "Unknown",
                    coordinates: { latitude: 0, longitude: 0 },
                },
            });

            // Raw insert with out-of-range coordinates bypassing Mongoose validation
            const rawInvalidCoordsId = new Types.ObjectId();
            await IssueModel.collection.insertOne({
                _id: rawInvalidCoordsId,
                createdBy: citizenId,
                title: "MapTest Public OutOfRange Coords",
                description: "Invalid latitude 999",
                category: category._id,
                images: [],
                visibility: IssueVisibility.PUBLIC,
                status: IssueStatus.VERIFIED,
                isCommunityIssue: false,
                communityParticipantCount: 0,
                location: {
                    address: "Invalid Coords St",
                    coordinates: { latitude: 999, longitude: 76.3 },
                },
                createdAt: new Date(),
                updatedAt: new Date(),
            });

            createdIssueIds.push(
                pubReported._id,
                pubFundraisingCommunity._id,
                pubPlanned._id,
                pubResolved._id,
                pubRejected._id,
                privReported._id,
                privVerifiedMember._id,
                pubZeroCoords._id,
                rawInvalidCoordsId
            );

            // 3. Query public map as citizen (reporter) and as private member
            console.log("\n--- Part C: Public Map Privacy, Visibility & Coordinates checks ---");
            for (const [label, token] of [
                ["reporter", citizenToken],
                ["private member", memberToken],
            ] as const) {
                const mapRes = await fetch(
                    `${baseUrl}/api/v1/issues/public-map?limit=500`,
                    { headers: { Cookie: `accessToken=${token}` } }
                );
                assert.equal(mapRes.status, HttpStatusCode.OK);
                const mapBody = (await mapRes.json()) as {
                    success: boolean;
                    issues: Array<Record<string, unknown>>;
                    summary: Record<string, number>;
                    totalMatching: number;
                };
                assert.equal(mapBody.success, true);

                const returnedIds = new Set(mapBody.issues.map((i) => i.id as string));

                // Permitted PUBLIC mappable issues appear
                assert.equal(returnedIds.has(pubReported._id.toString()), true);
                assert.equal(returnedIds.has(pubFundraisingCommunity._id.toString()), true);
                assert.equal(returnedIds.has(pubPlanned._id.toString()), true);
                assert.equal(returnedIds.has(pubResolved._id.toString()), true);

                // REJECTED, PRIVATE (even for reporter or member!), and invalid coords NEVER appear
                assert.equal(returnedIds.has(pubRejected._id.toString()), false, `Rejected excluded for ${label}`);
                assert.equal(returnedIds.has(privReported._id.toString()), false, `Private reported excluded for ${label}`);
                assert.equal(returnedIds.has(privVerifiedMember._id.toString()), false, `Private member issue excluded for ${label}`);
                assert.equal(returnedIds.has(pubZeroCoords._id.toString()), false, `Zero coords excluded for ${label}`);
                assert.equal(returnedIds.has(rawInvalidCoordsId.toString()), false, `Invalid coords excluded for ${label}`);

                // Sensitive fields NEVER exposed
                const payloadText = JSON.stringify(mapBody.issues);
                assert.equal(payloadText.includes("Secret Reporter Identity"), false);
                assert.equal(payloadText.includes(citizenId.toString()), false);
                assert.equal(payloadText.includes("SECRET_FULL_STREET_ADDRESS_42"), false);
                assert.equal(payloadText.includes("682016"), false);
                assert.equal(payloadText.includes("SECRET_DESCRIPTION_SHOULD_NOT_APPEAR_ON_MAP"), false);
                assert.equal(payloadText.includes("INTERNAL_MODERATION_REJECTION_NOTE"), false);
                assert.equal(payloadText.includes("SECRET_PRIVATE_"), false);

                const sample = mapBody.issues.find((i) => i.id === pubReported._id.toString());
                assert(sample, "Sample public issue must be present");
                assert.equal("createdBy" in sample, false);
                assert.equal("reporterName" in sample, false);
                assert.equal("rejectionReason" in sample, false);
                assert.equal("description" in sample, false);
                assert.equal("images" in sample, false);
                assert.equal("address" in (sample.location as Record<string, unknown>), false);
                assert.equal((sample.location as Record<string, unknown>).locality, "Ernakulam South");
                assert.equal((sample.location as Record<string, unknown>).city, "Kochi");
            }
            console.log("✔ Public map authorization, coordinate filtering & zero-PII checks passed.");

            // 4. Filter & Limit invariance on summary
            const filteredRes = await fetch(
                `${baseUrl}/api/v1/issues/public-map?limit=1&statusGroup=IN_PROGRESS&category=${category._id.toString()}`,
                { headers: { Cookie: `accessToken=${citizenToken}` } }
            );
            assert.equal(filteredRes.status, HttpStatusCode.OK);
            const filteredBody = (await filteredRes.json()) as {
                issues: Array<{ id: string; status: string }>;
                summary: Record<string, number>;
            };
            assert.equal(filteredBody.issues.length <= 1, true);
            if (filteredBody.issues[0]) {
                assert.equal(filteredBody.issues[0].id, pubFundraisingCommunity._id.toString());
            }
            assert.equal((filteredBody.summary.total ?? 0) >= 4, true, "Summary must reflect unfiltered public mappable dataset");

            const badCatRes = await fetch(
                `${baseUrl}/api/v1/issues/public-map?category=not-an-object-id`,
                { headers: { Cookie: `accessToken=${citizenToken}` } }
            );
            assert.equal(badCatRes.status, HttpStatusCode.BAD_REQUEST);

            // 5. Public Statistics Delta Verification
            console.log("\n--- Part D: Public Statistics Aggregation checks ---");
            const statsRes = await fetch(`${baseUrl}/api/v1/issues/public-stats`, {
                headers: { Cookie: `accessToken=${citizenToken}` },
            });
            assert.equal(statsRes.status, HttpStatusCode.OK);
            const statsBody = (await statsRes.json()) as {
                success: boolean;
                stats: Record<string, number>;
            };
            const afterStats = statsBody.stats;

            // Public non-rejected created: pubReported, pubFundraisingCommunity, pubPlanned, pubResolved, pubZeroCoords, rawInvalidCoordsId = 6
            // Excluded: pubRejected, privReported, privVerifiedMember = 3
            assert.equal(
                (afterStats.publicIssuesReported ?? 0) - (baselineStats.publicIssuesReported ?? 0),
                6,
                "publicIssuesReported must include only PUBLIC non-rejected issues"
            );
            assert.equal(
                (afterStats.reportedCount ?? 0) - (baselineStats.reportedCount ?? 0),
                1
            );
            assert.equal(
                (afterStats.verifiedCount ?? 0) - (baselineStats.verifiedCount ?? 0),
                2
            );
            assert.equal(
                (afterStats.inProgressCount ?? 0) - (baselineStats.inProgressCount ?? 0),
                2
            );
            assert.equal(
                (afterStats.resolvedCount ?? 0) - (baselineStats.resolvedCount ?? 0),
                1
            );
            assert.equal(
                (afterStats.communityActivitiesCount ?? 0) - (baselineStats.communityActivitiesCount ?? 0),
                1,
                "Private community activity must NOT be counted in public communityActivitiesCount"
            );
            assert.equal(
                (afterStats.mappableIssuesCount ?? 0) - (baselineStats.mappableIssuesCount ?? 0),
                4,
                "mappableIssuesCount must exclude invalid/(0,0) coordinates, private, and rejected issues"
            );
            console.log("✔ Public statistics aggregation & privacy boundary checks passed.");

            // 6. Existing feed and issue detail authorization rules remain intact
            console.log("\n--- Part E: Existing feed & issue details authorization regression checks ---");
            const reporterFeed = await getFeedIssuesUseCase.execute(citizenId.toString(), 1, 50, {
                search: "SECRET_PRIVATE_",
            });
            assert.equal(
                reporterFeed.items.some((item) => item.id === privVerifiedMember._id.toString()),
                true,
                "Existing feed still authorizes reporter for their private verified issue"
            );

            await assert.rejects(
                async () => getIssueByIdUseCase.execute(privVerifiedMember._id.toString(), outsiderId.toString(), [Role.USER]),
                (err: unknown) => err instanceof ApiError && err.statusCode === HttpStatusCode.FORBIDDEN
            );
            await assert.rejects(
                async () => getIssueByIdUseCase.execute(pubRejected._id.toString(), outsiderId.toString(), [Role.USER]),
                (err: unknown) => err instanceof ApiError && err.statusCode === HttpStatusCode.FORBIDDEN
            );
            console.log("✔ Existing feed & GetIssueByIdUseCase authorization rules unchanged.");
        } finally {
            await new Promise<void>((resolve) => httpServer.close(() => resolve()));
        }

        console.log("\n>>> ALL PUBLIC MAP & STATS AUTHORIZATION TESTS PASSED! <<<\n");
    } finally {
        if (createdIssueIds.length > 0) {
            await PrivateIssueMemberModel.deleteMany({ issueId: { $in: createdIssueIds } });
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

runTests().catch((err) => {
    console.error("Test execution failed:", err);
    process.exit(1);
});
