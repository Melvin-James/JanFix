import "./helpers/loadTestEnv.ts";
import { resolveSafeTestMongoUri } from "./helpers/janFixFundsTestHelper.ts";
import assert from "node:assert/strict";
import mongoose, { Types } from "mongoose";
import type { Response } from "express";

import { IssueStatus } from "../domain/enums/IssueStatus.ts";
import { IssueVisibility } from "../domain/enums/IssueVisibility.ts";
import { ExecutionStatus } from "../domain/enums/ExecutionStatus.ts";
import { ProposalStatus } from "../domain/enums/ProposalStatus.ts";
import { ProposalFundingType } from "../domain/enums/ProposalFundingType.ts";
import { ProposalWindowStatus } from "../domain/enums/ProposalWindowStatus.ts";
import { ProviderType } from "../domain/enums/ProviderType.ts";
import { Role } from "../domain/enums/Role.ts";
import { AuthProvider } from "../domain/enums/AuthProvider.ts";
import { AccountStatus } from "../domain/enums/AccountStatus.ts";
import { ApplicationStatus } from "../domain/enums/ApplicationStatus.ts";
import { ProviderStatus } from "../domain/enums/ProviderStatus.ts";
import { NotificationType } from "../domain/enums/NotificationType.ts";

import { CategoryModel } from "../infrastructure/models/CategoryModel.ts";
import { UserModel } from "../infrastructure/models/UserModel.ts";
import { IssueModel } from "../infrastructure/models/IssueModel.ts";
import { ProposalModel } from "../infrastructure/models/ProposalModel.ts";
import { ProviderWalletModel } from "../infrastructure/models/ProviderWalletModel.ts";
import { ProviderWalletTransactionModel } from "../infrastructure/models/ProviderWalletTransactionModel.ts";
import { NotificationModel } from "../infrastructure/models/NotificationModel.ts";

import { IssueRepository } from "../infrastructure/repositories/IssueRepository.ts";
import { ProposalRepository } from "../infrastructure/repositories/ProposalRepository.ts";
import { GetIssuesWithProposalsUseCase } from "../application/use-cases/admin/GetIssuesWithProposalsUseCase.ts";
import { GetAdminDashboardUseCase } from "../application/use-cases/admin/GetAdminDashboardUseCase.ts";
import { AdminController } from "../presentation/controllers/admin/AdminController.ts";
import { authorizeRoles } from "../presentation/middlewares/roleMiddleware.ts";

import type { IStorageService } from "../application/services/IStorageService.ts";
import type { AuthRequest } from "../shared/types/AuthRequest.ts";
import ApiError from "../shared/utils/apiError.ts";
import { HttpStatusCode } from "../shared/enums/HttpStatusCode.ts";
import { ISSUE_INTERACTION_WINDOW_MS } from "../shared/utils/issueEligibility.ts";


const mockStorageService: IStorageService = {
    upload: async () => ({
        key: "mock.jpg",
        originalName: "mock.jpg",
        mimeType: "image/jpeg",
        size: 100,
        url: "https://example.com/mock.jpg",
    }),
    getPresignedUrl: async (key: string) => `https://signed-presigned.example.com/${key}?X-Amz-Signature=ok`,
    delete: async () => {},
};

const roadmap = [{ heading: "Step 1", description: "Work", startTime: "09:00", endTime: "17:00", order: 1 }];

async function runTests() {
    console.log("=== Starting Admin Dashboard API Tests ===");
    const mongoUri = resolveSafeTestMongoUri();

    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });

    const createdCategoryIds: Types.ObjectId[] = [];
    const createdUserIds: Types.ObjectId[] = [];
    const createdIssueIds: Types.ObjectId[] = [];
    const createdProposalIds: Types.ObjectId[] = [];
    const createdNotificationIds: Types.ObjectId[] = [];

    const now = new Date("2026-07-01T10:00:00.000Z");

    try {
        const cat = await CategoryModel.create({
            name: `AdminDash_${Date.now()}`,
            description: "Admin dash cat",
            isActive: true,
        });
        createdCategoryIds.push(cat._id);

        const admin1Id = new Types.ObjectId();
        const admin2Id = new Types.ObjectId();
        const citizenId = new Types.ObjectId();
        const providerId = new Types.ObjectId();
        const applicantId = new Types.ObjectId();
        createdUserIds.push(admin1Id, admin2Id, citizenId, providerId, applicantId);

        await UserModel.create([
            {
                _id: admin1Id,
                fullName: "Admin One",
                email: `adm1_${Date.now()}@test.com`,
                password: "hash",
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
                roles: [Role.ADMIN],
            },
            {
                _id: admin2Id,
                fullName: "Admin Two",
                email: `adm2_${Date.now()}@test.com`,
                password: "hash",
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
                roles: [Role.ADMIN],
            },
            {
                _id: citizenId,
                fullName: "Ravi Citizen",
                email: `cit_${Date.now()}@test.com`,
                password: "hash",
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
                roles: [Role.USER],
            },
            {
                _id: providerId,
                fullName: "BuildCare",
                email: `prov_${Date.now()}@test.com`,
                password: "hash",
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
                roles: [Role.USER, Role.SERVICE_PROVIDER],
                activeMode: "SERVICE_PROVIDER",
                providerProfile: {
                    identity: {
                        providerType: ProviderType.NGO,
                        providerName: "BuildCare Civic Trust",
                        phone: "9988776655",
                    },
                    workPreferences: { categoriesWillingToWork: [cat._id.toString()] },
                    status: {
                        applicationStatus: ApplicationStatus.APPROVED,
                        providerStatus: ProviderStatus.ACTIVE,
                        submittedAt: new Date(now.getTime() - 10 * 86400000),
                        reviewedAt: new Date(now.getTime() - 9 * 86400000),
                    },
                },
            },
            {
                _id: applicantId,
                fullName: "Pending Applicant",
                email: `app_${Date.now()}@test.com`,
                password: "hash",
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
                roles: [Role.USER],
                providerProfile: {
                    identity: {
                        providerType: ProviderType.INDIVIDUAL,
                        providerName: "Pending Pro",
                        phone: "9988776644",
                    },
                    status: {
                        applicationStatus: ApplicationStatus.UNDER_REVIEW,
                        submittedAt: new Date(now.getTime() - 3600000),
                    },
                },
            },
        ]);

        const issueRepo = new IssueRepository();
        const proposalRepo = new ProposalRepository();
        const getIssuesWithProposalsUseCase = new GetIssuesWithProposalsUseCase(proposalRepo, mockStorageService);
        const getAdminDashboardUseCase = new GetAdminDashboardUseCase(issueRepo, mockStorageService);

        const controller = new AdminController(
            {} as never, {} as never, {} as never, {} as never, {} as never,
            {} as never, {} as never, {} as never, {} as never, {} as never,
            {} as never, {} as never, {} as never, {} as never, {} as never,
            {} as never, undefined, undefined, undefined, undefined, undefined,
            undefined, undefined, undefined,
            getAdminDashboardUseCase
        );

        // Record baseline counts before inserting test-specific issues
        const baseline = await getAdminDashboardUseCase.execute(now);

        // Issue IDs
        const eligibleReportedId = new Types.ObjectId();
        const inWindowReportedId = new Types.ObjectId();
        const closedWithPropId = new Types.ObjectId();
        const closedZeroPropId = new Types.ObjectId();
        const nocPendingId = new Types.ObjectId();
        const readyReleaseId = new Types.ObjectId();
        const postponementId = new Types.ObjectId();
        const communityCompletionId = new Types.ObjectId();
        const ngoCompletionId = new Types.ObjectId();
        const ngoPlannedOnlyId = new Types.ObjectId();
        const delayedId = new Types.ObjectId();
        const missingScheduleId = new Types.ObjectId();
        const missingFinalReleaseResolvedId = new Types.ObjectId();

        createdIssueIds.push(
            eligibleReportedId,
            inWindowReportedId,
            closedWithPropId,
            closedZeroPropId,
            nocPendingId,
            readyReleaseId,
            postponementId,
            communityCompletionId,
            ngoCompletionId,
            ngoPlannedOnlyId,
            delayedId,
            missingScheduleId,
            missingFinalReleaseResolvedId,
        );

        // Ensure eligibleReported is strictly older than threshold & oldest of all for top-8 placement
        const veryOldEligibleDate = new Date("2020-01-01T00:00:00.000Z");
        const inWindowDate = new Date(now.getTime() - Math.floor(ISSUE_INTERACTION_WINDOW_MS / 2));

        await IssueModel.create([
            {
                _id: eligibleReportedId,
                createdBy: citizenId,
                title: "Eligible Old Report",
                description: "Ready for verification",
                category: cat._id,
                visibility: IssueVisibility.PUBLIC,
                status: IssueStatus.REPORTED,
                createdAt: veryOldEligibleDate,
                updatedAt: veryOldEligibleDate,
                location: { address: "Rd 1", coordinates: { latitude: 10, longitude: 76 } },
                images: [],
            },
            {
                _id: inWindowReportedId,
                createdBy: citizenId,
                title: "Fresh In-Window Report",
                description: "Inside interaction window",
                category: cat._id,
                visibility: IssueVisibility.PRIVATE,
                status: IssueStatus.REPORTED,
                createdAt: inWindowDate,
                updatedAt: inWindowDate,
                location: { address: "Rd 2", coordinates: { latitude: 10, longitude: 76 } },
                images: [],
            },
            {
                _id: closedWithPropId,
                createdBy: citizenId,
                title: "Closed Window With Proposals",
                description: "Awaiting selection",
                category: cat._id,
                visibility: IssueVisibility.PUBLIC,
                status: IssueStatus.VERIFIED,
                proposalWindowStatus: ProposalWindowStatus.OPEN,
                proposalDeadlineAt: new Date("2020-01-02T00:00:00.000Z"),
                location: { address: "Rd 3", coordinates: { latitude: 10, longitude: 76 } },
                images: [],
            },
            {
                _id: closedZeroPropId,
                createdBy: citizenId,
                title: "Closed Window Zero Proposals",
                description: "No proposals submitted",
                category: cat._id,
                visibility: IssueVisibility.PUBLIC,
                status: IssueStatus.VERIFIED,
                proposalWindowStatus: ProposalWindowStatus.CLOSED,
                proposalDeadlineAt: new Date("2020-01-02T01:00:00.000Z"),
                location: { address: "Rd 4", coordinates: { latitude: 10, longitude: 76 } },
                images: [],
            },
        ]);

        const closedPropId = new Types.ObjectId();
        createdProposalIds.push(closedPropId);
        await ProposalModel.create({
            _id: closedPropId,
            issueId: closedWithPropId,
            providerId,
            providerType: ProviderType.NGO,
            status: ProposalStatus.SUBMITTED,
            fundingType: ProposalFundingType.COMMUNITY_FUNDING,
            issueSnapshot: { title: "Closed Window With Proposals", description: "Closed window description" },
            estimatedTeamSize: 2,
            estimatedDurationHours: 4,
            budgetItems: [{ heading: "Tools", amountPaise: 100000 }],
            totalBudgetPaise: 100000,
            executionRoadmap: roadmap,
            submittedAt: new Date("2020-01-01T12:00:00.000Z"),
        });

        // NOC pending review
        await IssueModel.create({
            _id: nocPendingId,
            createdBy: citizenId,
            title: "NOC Pending Review Issue",
            description: "NOC uploaded",
            category: cat._id,
            visibility: IssueVisibility.PUBLIC,
            status: IssueStatus.PERMISSION_PENDING,
            permissionReview: {
                authorityName: "PWD",
                submittedAt: now,
                status: "PENDING",
                document: { key: "noc/doc.pdf", url: "https://noc.pdf", originalName: "doc.pdf", mimeType: "application/pdf", size: 100 },
            },
            location: { address: "Rd 5", coordinates: { latitude: 10, longitude: 76 } },
            images: [],
        });

        // Helper for selected issues
        const createSelected = async (opts: {
            issueId: Types.ObjectId;
            title: string;
            status: IssueStatus;
            fundingType?: ProposalFundingType;
            executionDetails?: Record<string, unknown>;
            operationalReleased?: boolean;
            resolvedAt?: Date;
        }) => {
            const pId = new Types.ObjectId();
            createdProposalIds.push(pId);
            const fType = opts.fundingType ?? ProposalFundingType.COMMUNITY_FUNDING;
            await ProposalModel.create({
                _id: pId,
                issueId: opts.issueId,
                providerId,
                providerType: ProviderType.NGO,
                status: ProposalStatus.SELECTED,
                fundingType: fType,
                issueSnapshot: { title: opts.title, description: `${opts.title} snapshot desc` },
                estimatedTeamSize: 3,
                estimatedDurationHours: 6,
                budgetItems: fType === ProposalFundingType.COMMUNITY_FUNDING ? [{ heading: "Fix", amountPaise: 500000 }] : [],
                totalBudgetPaise: fType === ProposalFundingType.COMMUNITY_FUNDING ? 500000 : 0,
                executionRoadmap: roadmap,
                ...(fType === ProposalFundingType.NGO_OWN_FUNDING
                    ? {
                        ngoDetails: {
                            requiresFunding: false,
                            participationMode: "TEAM_ONLY" as never,
                            requiresCommunityChat: false,
                        },
                    }
                    : {}),
                submittedAt: new Date(now.getTime() - 5 * 86400000),
            });

            await IssueModel.create({
                _id: opts.issueId,
                createdBy: citizenId,
                title: opts.title,
                description: opts.title,
                category: cat._id,
                visibility: IssueVisibility.PUBLIC,
                status: opts.status,
                selectedProposalId: pId,
                proposalSelectedAt: new Date(now.getTime() - 4 * 86400000),
                ...(opts.status === IssueStatus.GOAL_REACHED ? { goalReachedAt: new Date(now.getTime() - 3600000) } : {}),
                permissionApprovedAt: new Date(now.getTime() - 2 * 86400000),
                ...(opts.resolvedAt ? { resolvedAt: opts.resolvedAt } : {}),
                fundingSnapshot:
                    fType === ProposalFundingType.COMMUNITY_FUNDING
                        ? {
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
                            ...(opts.operationalReleased ? { operationalSupportReleasedAt: new Date("2020-01-03T00:00:00.000Z") } : {}),
                            selectedProposalId: pId,
                            selectedAt: new Date(now.getTime() - 4 * 86400000),
                        }
                        : {
                            fundingType: ProposalFundingType.NGO_OWN_FUNDING,
                            providerBudgetPaise: 0,
                            platformFeeRatePercent: 0,
                            platformFeePaise: 0,
                            fundingTargetPaise: 0,
                            amountRaisedPaise: 0,
                            selectedProposalId: pId,
                            selectedAt: new Date(now.getTime() - 4 * 86400000),
                        },
                ...(opts.executionDetails ? { executionDetails: opts.executionDetails as never } : {}),
                location: { address: "Site Rd", coordinates: { latitude: 10, longitude: 76 } },
                images: [],
            });
            return pId;
        };

        await createSelected({
            issueId: readyReleaseId,
            title: "Ready For Release Project",
            status: IssueStatus.GOAL_REACHED,
            executionDetails: {
                expectedStartDate: new Date("2026-07-05T00:00:00.000Z"),
                expectedStartDateSubmittedAt: now,
            },
        });

        await createSelected({
            issueId: postponementId,
            title: "Postponement Requested Project",
            status: IssueStatus.PLANNED,
            operationalReleased: true,
            executionDetails: {
                executionStatus: ExecutionStatus.POSTPONEMENT_REQUESTED,
                activeSchedule: {
                    version: 1,
                    scheduledStartAt: new Date("2026-07-02T03:30:00.000Z"),
                    dateKey: "2026-07-02",
                    timeOfDay: "09:00",
                    timezone: "Asia/Kolkata",
                    source: "ORIGINAL_PROPOSAL",
                    setAt: now,
                },
                activePostponementRequest: {
                    requestId: "p-req-1",
                    requestedBy: providerId,
                    requestedAt: new Date("2020-01-04T00:00:00.000Z"),
                    referencedScheduleStartAt: new Date("2026-07-02T03:30:00.000Z"),
                    reason: "Site utility blockage requires delay",
                    proofDocument: { key: "raw/secret.pdf", url: "https://s3.amazonaws.com/raw/secret.pdf", originalName: "secret.pdf", mimeType: "application/pdf", size: 10 },
                    previousExecutionStatus: ExecutionStatus.UPCOMING,
                    status: "PENDING",
                },
            },
        });

        const commCompPropId = await createSelected({
            issueId: communityCompletionId,
            title: "Community Completion Proof Issue",
            status: IssueStatus.PLANNED,
            operationalReleased: true,
            executionDetails: {
                executionStatus: ExecutionStatus.ONGOING,
                actualStartedAt: new Date(now.getTime() - 10 * 3600000),
                completionStatus: "PENDING",
                completionSubmittedAt: new Date("2020-01-04T01:00:00.000Z"),
                completionProofs: [
                    {
                        key: "proofs/first-thumb.jpg",
                        url: "https://permanent-bucket.s3.amazonaws.com/proofs/first-thumb.jpg",
                        originalName: "first.jpg",
                        mimeType: "image/jpeg",
                        size: 500,
                    },
                    {
                        key: "proofs/second.jpg",
                        url: "https://permanent-bucket.s3.amazonaws.com/proofs/second.jpg",
                        originalName: "second.jpg",
                        mimeType: "image/jpeg",
                        size: 500,
                    },
                ],
                activeSchedule: {
                    version: 1,
                    scheduledStartAt: new Date("2026-06-30T03:30:00.000Z"),
                    dateKey: "2026-06-30",
                    timeOfDay: "09:00",
                    timezone: "Asia/Kolkata",
                    source: "ORIGINAL_PROPOSAL",
                    setAt: new Date(now.getTime() - 2 * 86400000),
                },
            },
        });

        await createSelected({
            issueId: ngoCompletionId,
            title: "NGO Own-Funded Completion Proof",
            status: IssueStatus.PLANNED,
            fundingType: ProposalFundingType.NGO_OWN_FUNDING,
            executionDetails: {
                completionStatus: "PENDING",
                completionSubmittedAt: new Date("2020-01-04T02:00:00.000Z"),
                completionProofs: [
                    {
                        key: "proofs/ngo-thumb.jpg",
                        url: "https://permanent-bucket.s3.amazonaws.com/proofs/ngo-thumb.jpg",
                        originalName: "ngo.jpg",
                        mimeType: "image/jpeg",
                        size: 500,
                    },
                ],
            },
        });

        await createSelected({
            issueId: ngoPlannedOnlyId,
            title: "NGO Own-Funded Planned Only",
            status: IssueStatus.PLANNED,
            fundingType: ProposalFundingType.NGO_OWN_FUNDING,
        });

        await createSelected({
            issueId: delayedId,
            title: "Delayed Project Item",
            status: IssueStatus.PLANNED,
            operationalReleased: true,
            executionDetails: {
                executionStatus: ExecutionStatus.DELAYED,
                delayedDetectedAt: new Date("2020-01-04T03:00:00.000Z"),
                activeSchedule: {
                    version: 1,
                    scheduledStartAt: new Date(now.getTime() - 3600000),
                    dateKey: "2026-07-01",
                    timeOfDay: "08:00",
                    timezone: "Asia/Kolkata",
                    source: "ORIGINAL_PROPOSAL",
                    setAt: new Date(now.getTime() - 2 * 86400000),
                },
            },
        });

        await createSelected({
            issueId: missingScheduleId,
            title: "Missing Schedule Exception",
            status: IssueStatus.PLANNED,
            operationalReleased: true,
            executionDetails: { executionStatus: ExecutionStatus.UPCOMING },
        });

        // Resolved issue with NO completion wallet transaction -> missing completion release anomaly
        // (and omit operational support tx so missing operational release also detects, testing both & dedupe!)
        await createSelected({
            issueId: missingFinalReleaseResolvedId,
            title: "Resolved Missing Releases Anomaly",
            status: IssueStatus.RESOLVED,
            resolvedAt: now,
        });

        // Operational support tx on communityCompletionId so it's NOT flagged as missing op release
        await ProviderWalletModel.create({
            providerUserId: providerId,
            balancePaise: 120000, // intentional 20000 discrepancy vs 100000 tx
            totalCreditedPaise: 120000,
        });
        await ProviderWalletTransactionModel.create({
            providerUserId: providerId,
            issueId: communityCompletionId,
            proposalId: commCompPropId,
            type: "OPERATIONAL_SUPPORT",
            direction: "CREDIT",
            amountPaise: 100000,
            status: "COMPLETED",
            description: "Op release",
            releasedBy: admin1Id,
        });

        // Identical admin notifications sent to TWO admins -> must deduplicate!
        const notifTime = new Date(Date.now() + 60000);
        const n1 = await NotificationModel.create({
            recipientId: admin1Id,
            type: NotificationType.PERMISSION_SUBMITTED,
            title: "NOC Submitted",
            message: "Provider uploaded NOC.",
            issueId: nocPendingId,
            createdAt: notifTime,
        });
        const n2 = await NotificationModel.create({
            recipientId: admin2Id,
            type: NotificationType.PERMISSION_SUBMITTED,
            title: "NOC Submitted",
            message: "Provider uploaded NOC.",
            issueId: nocPendingId,
            createdAt: notifTime,
        });
        createdNotificationIds.push(n1._id, n2._id);

        // --- TEST 1: Admin Authorization ---
        console.log("1. Testing Admin authorization...");
        assert.throws(
            () => {
                authorizeRoles(Role.ADMIN)(
                    { user: { userId: citizenId.toString(), roles: [Role.USER] } } as unknown as AuthRequest,
                    {} as Response,
                    () => {}
                );
            },
            (e: unknown) => e instanceof ApiError && e.statusCode === HttpStatusCode.FORBIDDEN
        );

        let adminBody: { success?: boolean; dashboard?: unknown } = {};
        await new Promise<void>((resolve, reject) => {
            controller.getDashboard(
                { user: { userId: admin1Id.toString(), roles: [Role.ADMIN] } } as unknown as AuthRequest,
                {
                    status: () => ({
                        json: (b: typeof adminBody) => { adminBody = b; resolve(); },
                    }),
                } as unknown as Response,
                (e?: unknown) => { if (e) reject(e); else resolve(); }
            );
        });
        assert.equal(adminBody.success, true);

        // --- TEST 2-14: Full Admin Dashboard Assertions ---
        const dash = await getAdminDashboardUseCase.execute(now);

        console.log("2. Testing reported issues eligible vs in-window separation & sorting...");
        assert.equal(
            dash.kpis.awaitingVerification.eligibleCount,
            baseline.kpis.awaitingVerification.eligibleCount + 1
        );
        assert.equal(
            dash.kpis.awaitingVerification.inWindowCount,
            baseline.kpis.awaitingVerification.inWindowCount + 1
        );
        const eligibleItem = dash.recentReportedIssues.find((r) => r.id === eligibleReportedId.toString());
        assert(eligibleItem?.isReviewEligible === true);

        console.log("3-4. Testing closed proposal windows & shared filter...");
        assert.equal(
            dash.kpis.closedProposalWindows.awaitingSelectionCount,
            baseline.kpis.closedProposalWindows.awaitingSelectionCount + 1
        );
        assert.equal(
            dash.kpis.closedProposalWindows.zeroProposalExpiredCount,
            baseline.kpis.closedProposalWindows.zeroProposalExpiredCount + 1
        );
        assert(dash.closedProposalWindows.awaitingSelection.some((w) => w.issueId === closedWithPropId.toString()));
        assert(dash.closedProposalWindows.noProposals.some((w) => w.issueId === closedZeroPropId.toString()));

        const filteredClosed = await getIssuesWithProposalsUseCase.execute(1, 20, {
            windowState: "CLOSED_PENDING_SELECTION",
        });
        assert(filteredClosed.items.some((i) => i.issueId === closedWithPropId.toString()));

        console.log("5-6. Testing NOC pending & Ready operational release...");
        assert(dash.kpis.nocReviewsPendingCount >= baseline.kpis.nocReviewsPendingCount + 1);
        assert(dash.kpis.readyForOperationalReleaseCount >= baseline.kpis.readyForOperationalReleaseCount + 1);
        const readyCard = dash.readyForOperationalRelease.find((r) => r.issueId === readyReleaseId.toString());
        assert(readyCard, "Ready release card should appear");
        assert.equal(readyCard.providerBudgetPaise, 500000);
        assert.equal(readyCard.operationalSupportPaise, 100000);

        console.log("7-9. Testing postponement, completion review & NGO separation...");
        assert(dash.executionOversight.postponementRequests.some((p) => p.issueId === postponementId.toString()));
        const commCompCard = dash.completionReviews.find((c) => c.issueId === communityCompletionId.toString());
        const ngoCompCard = dash.completionReviews.find((c) => c.issueId === ngoCompletionId.toString());
        assert(commCompCard, "Community completion submission included");
        assert(ngoCompCard, "NGO own-funded completion submission included");
        assert.match(commCompCard.firstProofThumbnailUrl ?? "", /X-Amz-Signature=ok/);
        assert(!commCompCard.firstProofThumbnailUrl?.includes("s3.amazonaws.com"));
        assert.equal(ngoCompCard.linkTo, `/admin/issues/${ngoCompletionId.toString()}`);

        // NGO own-funded PLANNED appears in separate section and NEVER in missing schedule or operational release
        assert(dash.ngoOwnFundedExecution.items.some((n) => n.issueId === ngoPlannedOnlyId.toString()));
        assert(!dash.readyForOperationalRelease.some((r) => r.issueId === ngoPlannedOnlyId.toString()));

        console.log("10-13. Testing exceptions, missing release detection, reconciliation, activity dedupe...");
        assert(dash.exceptions.some((e) => e.issueId === delayedId.toString() && e.type === "DELAYED_EXECUTION"));
        assert(dash.exceptions.some((e) => e.issueId === missingScheduleId.toString() && e.type === "MISSING_ACTIVE_SCHEDULE"));
        assert(!dash.exceptions.some((e) => e.issueId === ngoPlannedOnlyId.toString()), "NGO PLANNED without schedule must not be flagged");
        assert(dash.exceptions.some((e) => e.issueId === missingFinalReleaseResolvedId.toString() && e.type === "MISSING_COMPLETION_RELEASE"));
        assert(dash.exceptions.some((e) => e.providerUserId === providerId.toString() && e.type === "WALLET_RECONCILIATION_DISCREPANCY"));

        // Notification deduplication: only ONE entry for PERMISSION_SUBMITTED on nocPendingId across 2 admins
        const permNotifs = dash.recentActivity.filter(
            (a) => a.issueId === nocPendingId.toString() && a.kind === "ADMIN_NOTIFICATION"
        );
        assert.equal(permNotifs.length, 1, "Duplicate notifications across admins must be deduplicated");

        // No duplicate KPI count on missingFinalReleaseResolvedId (missing BOTH op and comp release -> counted once in unique issue exceptions!)
        assert(dash.kpis.delayedAndExceptionalProjects.missingOperationalReleaseCount >= 1);
        assert(dash.kpis.delayedAndExceptionalProjects.missingCompletionReleaseCount >= 1);
        assert(dash.kpis.delayedAndExceptionalProjects.walletReconciliationDiscrepancyCount >= 1);

        // 14. Read-only guarantee
        const readyCheck = await IssueModel.findById(readyReleaseId).lean();
        assert.equal(readyCheck?.status, IssueStatus.GOAL_REACHED);
        assert.equal(readyCheck?.fundingSnapshot?.operationalSupportReleasedAt, undefined);

        console.log("=== ALL ADMIN DASHBOARD TESTS PASSED! ===");
    } finally {
        await Promise.all([
            IssueModel.deleteMany({ _id: { $in: createdIssueIds } }),
            ProposalModel.deleteMany({ _id: { $in: createdProposalIds } }),
            ProviderWalletModel.deleteMany({ providerUserId: { $in: createdUserIds } }),
            ProviderWalletTransactionModel.deleteMany({ providerUserId: { $in: createdUserIds } }),
            NotificationModel.deleteMany({ _id: { $in: createdNotificationIds } }),
            CategoryModel.deleteMany({ _id: { $in: createdCategoryIds } }),
            UserModel.deleteMany({ _id: { $in: createdUserIds } }),
        ]);
        await mongoose.disconnect();
    }
}

runTests().catch((err) => {
    console.error("Admin dashboard test failed:", err);
    process.exit(1);
});
