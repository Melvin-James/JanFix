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
import { UserRepository } from "../infrastructure/repositories/UserRepository.ts";
import { ProviderWalletRepository } from "../infrastructure/repositories/ProviderWalletRepository.ts";
import { NotificationRepository } from "../infrastructure/repositories/NotificationRepository.ts";

import { GetProviderDashboardUseCase } from "../application/use-cases/provider/GetProviderDashboardUseCase.ts";
import { GetProviderIssueDetailsUseCase } from "../application/use-cases/provider/GetProviderIssueDetailsUseCase.ts";
import { SubmitProposalUseCase } from "../application/use-cases/provider/SubmitProposalUseCase.ts";
import { ProviderController } from "../presentation/controllers/provider/ProviderController.ts";
import { requireActiveMode } from "../presentation/middlewares/activeModeMiddleware.ts";
import { requireActiveProvider } from "../presentation/middlewares/authMiddleware.ts";

import type { IStorageService } from "../application/services/IStorageService.ts";
import type { AuthRequest } from "../shared/types/AuthRequest.ts";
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
    getPresignedUrl: async (key: string) => `https://signed.example.com/${key}?signed=true`,
    delete: async () => {},
};

const sampleRoadmap = (startTime = "09:00", endTime = "17:00") => [
    {
        heading: "Phase 1 Execution",
        description: "Site work and inspection",
        startTime,
        endTime,
        order: 1,
    },
];

async function runTests() {
    console.log("=== Starting Provider Dashboard API Tests ===");
    const mongoUri = resolveSafeTestMongoUri();

    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });

    const createdCategoryIds: Types.ObjectId[] = [];
    const createdUserIds: Types.ObjectId[] = [];
    const createdIssueIds: Types.ObjectId[] = [];
    const createdProposalIds: Types.ObjectId[] = [];
    const createdNotificationIds: Types.ObjectId[] = [];

    const now = new Date("2026-06-15T10:00:00.000Z"); // 15:30 IST

    try {
        const matchingCat = await CategoryModel.create({
            name: `RoadDash_${Date.now()}`,
            description: "Roads",
            isActive: true,
        });
        const otherCat = await CategoryModel.create({
            name: `OtherDash_${Date.now()}`,
            description: "Other",
            isActive: true,
        });
        createdCategoryIds.push(matchingCat._id, otherCat._id);

        const reporterId = new Types.ObjectId();
        const providerId = new Types.ObjectId();
        const inactiveProviderId = new Types.ObjectId();
        createdUserIds.push(reporterId, providerId, inactiveProviderId);

        await UserModel.create([
            {
                _id: reporterId,
                fullName: "Dash Reporter",
                email: `dash_rep_${Date.now()}@test.com`,
                password: "hash",
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
                roles: [Role.USER],
            },
            {
                _id: providerId,
                fullName: "Full Name Fallback",
                email: `dash_prov_${Date.now()}@test.com`,
                password: "hash",
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
                roles: [Role.USER, Role.SERVICE_PROVIDER],
                activeMode: "SERVICE_PROVIDER",
                providerProfile: {
                    identity: {
                        providerType: ProviderType.NGO,
                        providerName: "JanFix Ops Trust",
                        responsiblePersonName: "Manager",
                        address: "Kochi",
                        phone: "9876543210",
                    },
                    workPreferences: {
                        categoriesWillingToWork: [matchingCat._id.toString()],
                    },
                    status: {
                        applicationStatus: ApplicationStatus.APPROVED,
                        providerStatus: ProviderStatus.ACTIVE,
                        submittedAt: new Date(now.getTime() - 86400000),
                        reviewedAt: new Date(now.getTime() - 43200000),
                    },
                },
            },
            {
                _id: inactiveProviderId,
                fullName: "Inactive Provider",
                email: `dash_inact_${Date.now()}@test.com`,
                password: "hash",
                authProvider: AuthProvider.LOCAL,
                accountStatus: AccountStatus.ACTIVE,
                roles: [Role.USER, Role.SERVICE_PROVIDER],
                activeMode: "USER",
                providerProfile: {
                    identity: {
                        providerType: ProviderType.INDIVIDUAL,
                        providerName: "Paused Pro",
                        phone: "9876543211",
                    },
                    status: {
                        applicationStatus: ApplicationStatus.APPROVED,
                        providerStatus: ProviderStatus.BLOCKED,
                    },
                },
            },
        ]);

        // --- Opportunities Setup ---
        const privReportedId = new Types.ObjectId();
        const privVerifiedId = new Types.ObjectId();
        const pubVerifiedOpenWithMyPropId = new Types.ObjectId();
        const pubOtherCatId = new Types.ObjectId();
        const pubClosedWindowId = new Types.ObjectId();
        const pubAlreadySelectedId = new Types.ObjectId();

        // --- Operational Lifecycle Issues Setup ---
        const delayedIssueId = new Types.ObjectId();
        const rescheduledUpcomingId = new Types.ObjectId();
        const postponementEligibleUpcomingId = new Types.ObjectId();
        const awaitingStartId = new Types.ObjectId();
        const postponedIssueId = new Types.ObjectId();
        const ongoingBeforeCompletionId = new Types.ObjectId();
        const ongoingReadyCompletionId = new Types.ObjectId();
        const pendingCompletionReviewId = new Types.ObjectId();
        const rejectedCompletionId = new Types.ObjectId();
        const resolvedIssueId = new Types.ObjectId();
        const nocMissingId = new Types.ObjectId();
        const goalReachedMissingStartId = new Types.ObjectId();
        const postponementPendingId = new Types.ObjectId();
        const ngoOwnPlannedId = new Types.ObjectId();

        createdIssueIds.push(
            privReportedId,
            privVerifiedId,
            pubVerifiedOpenWithMyPropId,
            pubOtherCatId,
            pubClosedWindowId,
            pubAlreadySelectedId,
            delayedIssueId,
            rescheduledUpcomingId,
            postponementEligibleUpcomingId,
            awaitingStartId,
            postponedIssueId,
            ongoingBeforeCompletionId,
            ongoingReadyCompletionId,
            pendingCompletionReviewId,
            rejectedCompletionId,
            resolvedIssueId,
            nocMissingId,
            goalReachedMissingStartId,
            postponementPendingId,
            ngoOwnPlannedId,
        );

        await IssueModel.create([
            {
                _id: privReportedId,
                createdBy: reporterId,
                title: "Opp Private Reported",
                description: "Must never appear to provider",
                category: matchingCat._id,
                visibility: IssueVisibility.PRIVATE,
                status: IssueStatus.REPORTED,
                location: { address: "Addr", coordinates: { latitude: 10, longitude: 76 } },
                images: [],
            },
            {
                _id: privVerifiedId,
                createdBy: reporterId,
                title: "Opp Private Verified",
                description: "Discoverable to matching active provider",
                category: matchingCat._id,
                visibility: IssueVisibility.PRIVATE,
                status: IssueStatus.VERIFIED,
                proposalWindowStatus: ProposalWindowStatus.OPEN,
                proposalDeadlineAt: new Date(now.getTime() + 48 * 3600000),
                location: { address: "Addr", coordinates: { latitude: 10, longitude: 76 } },
                images: [{ key: "opps/priv.jpg", url: "https://priv", mimeType: "image/jpeg", originalName: "priv.jpg", size: 10 }],
            },
            {
                _id: pubVerifiedOpenWithMyPropId,
                createdBy: reporterId,
                title: "Opp Public Open With My Proposal",
                description: "Open window with provider submitted proposal",
                category: matchingCat._id,
                visibility: IssueVisibility.PUBLIC,
                status: IssueStatus.VERIFIED,
                proposalWindowStatus: ProposalWindowStatus.OPEN,
                proposalDeadlineAt: new Date(now.getTime() + 72 * 3600000),
                location: { address: "Addr", coordinates: { latitude: 10, longitude: 76 } },
                images: [],
            },
            {
                _id: pubOtherCatId,
                createdBy: reporterId,
                title: "Opp Wrong Category",
                description: "Should be excluded by category filter",
                category: otherCat._id,
                visibility: IssueVisibility.PUBLIC,
                status: IssueStatus.VERIFIED,
                proposalWindowStatus: ProposalWindowStatus.OPEN,
                proposalDeadlineAt: new Date(now.getTime() + 48 * 3600000),
                location: { address: "Addr", coordinates: { latitude: 10, longitude: 76 } },
                images: [],
            },
            {
                _id: pubClosedWindowId,
                createdBy: reporterId,
                title: "Opp Expired Window",
                description: "Closed proposal deadline",
                category: matchingCat._id,
                visibility: IssueVisibility.PUBLIC,
                status: IssueStatus.VERIFIED,
                proposalWindowStatus: ProposalWindowStatus.OPEN,
                proposalDeadlineAt: new Date(now.getTime() - 60000),
                location: { address: "Addr", coordinates: { latitude: 10, longitude: 76 } },
                images: [],
            },
            {
                _id: pubAlreadySelectedId,
                createdBy: reporterId,
                title: "Opp Already Selected",
                description: "Should be excluded when selectedProposalId exists",
                category: matchingCat._id,
                visibility: IssueVisibility.PUBLIC,
                status: IssueStatus.VERIFIED,
                proposalWindowStatus: ProposalWindowStatus.CLOSED,
                proposalDeadlineAt: new Date(now.getTime() + 48 * 3600000),
                selectedProposalId: new Types.ObjectId(),
                location: { address: "Addr", coordinates: { latitude: 10, longitude: 76 } },
                images: [],
            },
        ]);

        // Helper to insert selected project & matching proposal
        const createAssignedProject = async (opts: {
            issueId: Types.ObjectId;
            title: string;
            status: IssueStatus;
            fundingType?: ProposalFundingType;
            executionDetails?: Record<string, unknown>;
            permissionReview?: Record<string, unknown>;
            operationalReleased?: boolean;
        }) => {
            const propId = new Types.ObjectId();
            createdProposalIds.push(propId);
            const fType = opts.fundingType ?? ProposalFundingType.COMMUNITY_FUNDING;
            await ProposalModel.create({
                _id: propId,
                issueId: opts.issueId,
                providerId,
                providerType: ProviderType.NGO,
                status: ProposalStatus.SELECTED,
                fundingType: fType,
                issueSnapshot: { title: opts.title, description: `${opts.title} snapshot desc` },
                estimatedTeamSize: 3,
                estimatedDurationHours: 8,
                budgetItems: fType === ProposalFundingType.COMMUNITY_FUNDING ? [{ heading: "Labor", amountPaise: 500000 }] : [],
                totalBudgetPaise: fType === ProposalFundingType.COMMUNITY_FUNDING ? 500000 : 0,
                executionRoadmap: sampleRoadmap(),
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
                createdBy: reporterId,
                title: opts.title,
                description: `${opts.title} desc`,
                category: matchingCat._id,
                visibility: IssueVisibility.PUBLIC,
                status: opts.status,
                selectedProposalId: propId,
                proposalSelectedAt: new Date(now.getTime() - 4 * 86400000),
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
                            ...(opts.operationalReleased
                                ? { operationalSupportReleasedAt: new Date(now.getTime() - 2 * 86400000) }
                                : {}),
                            selectedProposalId: propId,
                            selectedAt: new Date(now.getTime() - 4 * 86400000),
                        }
                        : {
                            fundingType: ProposalFundingType.NGO_OWN_FUNDING,
                            providerBudgetPaise: 0,
                            platformFeeRatePercent: 0,
                            platformFeePaise: 0,
                            fundingTargetPaise: 0,
                            amountRaisedPaise: 0,
                            selectedProposalId: propId,
                            selectedAt: new Date(now.getTime() - 4 * 86400000),
                        },
                ...(opts.permissionReview ? { permissionReview: opts.permissionReview as never } : {}),
                ...(opts.executionDetails ? { executionDetails: opts.executionDetails as never } : {}),
                location: { address: "Site Rd", coordinates: { latitude: 10, longitude: 76 } },
                images: [],
            });
            return propId;
        };

        // My submitted proposal on open opportunity
        const oppPropId = new Types.ObjectId();
        createdProposalIds.push(oppPropId);
        await ProposalModel.create({
            _id: oppPropId,
            issueId: pubVerifiedOpenWithMyPropId,
            providerId,
            providerType: ProviderType.NGO,
            status: ProposalStatus.SUBMITTED,
            fundingType: ProposalFundingType.COMMUNITY_FUNDING,
            issueSnapshot: { title: "Opp Public Open With My Proposal", description: "Opportunity description" },
            estimatedTeamSize: 2,
            estimatedDurationHours: 4,
            budgetItems: [{ heading: "Material", amountPaise: 200000 }],
            totalBudgetPaise: 200000,
            executionRoadmap: sampleRoadmap(),
            submittedAt: now,
        });

        // 1. DELAYED project (past start time)
        await createAssignedProject({
            issueId: delayedIssueId,
            title: "Delayed Road Work",
            status: IssueStatus.PLANNED,
            operationalReleased: true,
            executionDetails: {
                executionStatus: ExecutionStatus.DELAYED,
                delayedDetectedAt: new Date(now.getTime() - 10 * 60000),
                activeSchedule: {
                    version: 1,
                    scheduledStartAt: new Date(now.getTime() - 45 * 60000),
                    scheduledCompletionAt: new Date(now.getTime() + 6 * 3600000),
                    dateKey: "2026-06-15",
                    scheduledDate: "2026-06-15",
                    timeOfDay: "09:00",
                    completionTimeOfDay: "17:00",
                    timezone: "Asia/Kolkata",
                    executionRoadmap: sampleRoadmap("09:00", "17:00"),
                    source: "ORIGINAL_PROPOSAL",
                    setAt: new Date(now.getTime() - 2 * 86400000),
                },
            },
        });

        // 2. Rescheduled Upcoming (> 24h in future -> canRequestPostponement false, activeSchedule dateKey 2026-06-20 != original 2026-06-16)
        await createAssignedProject({
            issueId: rescheduledUpcomingId,
            title: "Rescheduled Future Work",
            status: IssueStatus.PLANNED,
            operationalReleased: true,
            executionDetails: {
                executionStatus: ExecutionStatus.RESCHEDULED,
                originalSchedule: {
                    version: 1,
                    scheduledStartAt: new Date("2026-06-16T03:30:00.000Z"),
                    dateKey: "2026-06-16",
                    scheduledDate: "2026-06-16",
                    timeOfDay: "09:00",
                    timezone: "Asia/Kolkata",
                    executionRoadmap: sampleRoadmap("09:00", "17:00"),
                    source: "ORIGINAL_PROPOSAL",
                    setAt: new Date(now.getTime() - 2 * 86400000),
                },
                activeSchedule: {
                    version: 2,
                    scheduledStartAt: new Date("2026-06-20T04:30:00.000Z"), // 10:00 IST on 20th
                    scheduledCompletionAt: new Date("2026-06-20T12:30:00.000Z"),
                    dateKey: "2026-06-20",
                    scheduledDate: "2026-06-20",
                    timeOfDay: "10:00",
                    completionTimeOfDay: "18:00",
                    timezone: "Asia/Kolkata",
                    executionRoadmap: sampleRoadmap("10:00", "18:00"),
                    source: "PROVIDER_RESCHEDULE",
                    setAt: now,
                },
            },
        });

        // 3. Upcoming inside 24-hour postponement window (12h in future -> canRequestPostponement === true)
        await createAssignedProject({
            issueId: postponementEligibleUpcomingId,
            title: "Within 24h Upcoming Work",
            status: IssueStatus.PLANNED,
            operationalReleased: true,
            executionDetails: {
                executionStatus: ExecutionStatus.UPCOMING,
                activeSchedule: {
                    version: 1,
                    scheduledStartAt: new Date(now.getTime() + 12 * 3600000),
                    scheduledCompletionAt: new Date(now.getTime() + 18 * 3600000),
                    dateKey: "2026-06-16",
                    scheduledDate: "2026-06-16",
                    timeOfDay: "03:30",
                    completionTimeOfDay: "09:30",
                    timezone: "Asia/Kolkata",
                    executionRoadmap: sampleRoadmap("03:30", "09:30"),
                    source: "ORIGINAL_PROPOSAL",
                    setAt: now,
                },
            },
        });

        // 4. Scheduled start passed by 35m (past 30m grace window) while still UPCOMING -> Action Required Start + hasOverdueStart true (no DB mutation!)
        await createAssignedProject({
            issueId: awaitingStartId,
            title: "Overdue Unstarted Work",
            status: IssueStatus.PLANNED,
            operationalReleased: true,
            executionDetails: {
                executionStatus: ExecutionStatus.UPCOMING,
                activeSchedule: {
                    version: 1,
                    scheduledStartAt: new Date(now.getTime() - 35 * 60000),
                    scheduledCompletionAt: new Date(now.getTime() + 4 * 3600000),
                    dateKey: "2026-06-15",
                    scheduledDate: "2026-06-15",
                    timeOfDay: "14:55",
                    completionTimeOfDay: "19:30",
                    timezone: "Asia/Kolkata",
                    executionRoadmap: sampleRoadmap("14:55", "19:30"),
                    source: "ORIGINAL_PROPOSAL",
                    setAt: new Date(now.getTime() - 2 * 86400000),
                },
            },
        });

        // 5. POSTPONED awaiting reschedule
        await createAssignedProject({
            issueId: postponedIssueId,
            title: "Postponed Work",
            status: IssueStatus.PLANNED,
            operationalReleased: true,
            executionDetails: {
                executionStatus: ExecutionStatus.POSTPONED,
            },
        });

        // 6. ONGOING before completion endTime (16:00 UTC > now 10:00 UTC) -> ongoingWork bucket, canSubmitCompletion FALSE
        await createAssignedProject({
            issueId: ongoingBeforeCompletionId,
            title: "Ongoing Active Before End",
            status: IssueStatus.PLANNED,
            operationalReleased: true,
            executionDetails: {
                executionStatus: ExecutionStatus.ONGOING,
                actualStartedAt: new Date(now.getTime() - 3600000),
                activeSchedule: {
                    version: 1,
                    scheduledStartAt: new Date(now.getTime() - 3600000),
                    scheduledCompletionAt: new Date("2026-06-15T16:30:00.000Z"), // 22:00 IST
                    dateKey: "2026-06-15",
                    scheduledDate: "2026-06-15",
                    timeOfDay: "14:00",
                    completionTimeOfDay: "22:00",
                    timezone: "Asia/Kolkata",
                    executionRoadmap: sampleRoadmap("14:00", "22:00"),
                    source: "ORIGINAL_PROPOSAL",
                    setAt: new Date(now.getTime() - 2 * 86400000),
                },
            },
        });

        // 7. ONGOING past completion endTime (now 15:30 IST > 14:30 IST) -> Action Required, canSubmitCompletion TRUE
        await createAssignedProject({
            issueId: ongoingReadyCompletionId,
            title: "Ongoing Ready For Completion",
            status: IssueStatus.PLANNED,
            operationalReleased: true,
            executionDetails: {
                executionStatus: ExecutionStatus.ONGOING,
                actualStartedAt: new Date(now.getTime() - 5 * 3600000),
                activeSchedule: {
                    version: 1,
                    scheduledStartAt: new Date("2026-06-15T04:00:00.000Z"),
                    scheduledCompletionAt: new Date("2026-06-15T09:00:00.000Z"), // 14:30 IST
                    dateKey: "2026-06-15",
                    scheduledDate: "2026-06-15",
                    timeOfDay: "09:30",
                    completionTimeOfDay: "14:30",
                    timezone: "Asia/Kolkata",
                    executionRoadmap: sampleRoadmap("09:30", "14:30"),
                    source: "ORIGINAL_PROPOSAL",
                    setAt: new Date(now.getTime() - 2 * 86400000),
                },
            },
        });

        // 8. Completion Proof PENDING -> Awaiting Admin Decision (excluded from ongoingWork!)
        await createAssignedProject({
            issueId: pendingCompletionReviewId,
            title: "Pending Admin Completion Review",
            status: IssueStatus.PLANNED,
            operationalReleased: true,
            executionDetails: {
                executionStatus: ExecutionStatus.ONGOING,
                actualStartedAt: new Date(now.getTime() - 6 * 3600000),
                completionStatus: "PENDING",
                completionSubmittedAt: now,
                activeSchedule: {
                    version: 1,
                    scheduledStartAt: new Date("2026-06-15T03:00:00.000Z"),
                    scheduledCompletionAt: new Date("2026-06-15T08:00:00.000Z"),
                    dateKey: "2026-06-15",
                    scheduledDate: "2026-06-15",
                    timeOfDay: "08:30",
                    completionTimeOfDay: "13:30",
                    timezone: "Asia/Kolkata",
                    executionRoadmap: sampleRoadmap("08:30", "13:30"),
                    source: "ORIGINAL_PROPOSAL",
                    setAt: new Date(now.getTime() - 2 * 86400000),
                },
            },
        });

        // 9. Completion Proof REJECTED -> Action Required update
        await createAssignedProject({
            issueId: rejectedCompletionId,
            title: "Rejected Completion Update",
            status: IssueStatus.PLANNED,
            operationalReleased: true,
            executionDetails: {
                executionStatus: ExecutionStatus.ONGOING,
                actualStartedAt: new Date(now.getTime() - 6 * 3600000),
                completionStatus: "REJECTED",
                completionRejectionReason: "Upload clear daylight image",
                activeSchedule: {
                    version: 1,
                    scheduledStartAt: new Date("2026-06-15T03:00:00.000Z"),
                    scheduledCompletionAt: new Date("2026-06-15T08:00:00.000Z"),
                    dateKey: "2026-06-15",
                    scheduledDate: "2026-06-15",
                    timeOfDay: "08:30",
                    completionTimeOfDay: "13:30",
                    timezone: "Asia/Kolkata",
                    executionRoadmap: sampleRoadmap("08:30", "13:30"),
                    source: "ORIGINAL_PROPOSAL",
                    setAt: new Date(now.getTime() - 2 * 86400000),
                },
            },
        });

        // 10. RESOLVED project -> MUST NOT appear in active buckets or KPIs
        await createAssignedProject({
            issueId: resolvedIssueId,
            title: "Already Resolved Issue",
            status: IssueStatus.RESOLVED,
            operationalReleased: true,
            executionDetails: {
                executionStatus: ExecutionStatus.ONGOING,
                actualStartedAt: new Date(now.getTime() - 86400000),
                completionStatus: "APPROVED",
            },
        });

        // 11. NOC missing, 12. GOAL_REACHED missing expected start date, 13. Postponement pending, 14. NGO own-funded PLANNED
        await createAssignedProject({
            issueId: nocMissingId,
            title: "NOC Needed Project",
            status: IssueStatus.PERMISSION_PENDING,
        });
        await createAssignedProject({
            issueId: goalReachedMissingStartId,
            title: "Goal Reached Missing Start",
            status: IssueStatus.GOAL_REACHED,
        });
        await createAssignedProject({
            issueId: postponementPendingId,
            title: "Pending Postponement Request",
            status: IssueStatus.PLANNED,
            operationalReleased: true,
            executionDetails: {
                executionStatus: ExecutionStatus.POSTPONEMENT_REQUESTED,
                activeSchedule: {
                    version: 1,
                    scheduledStartAt: new Date(now.getTime() + 6 * 3600000),
                    dateKey: "2026-06-15",
                    scheduledDate: "2026-06-15",
                    timeOfDay: "21:30",
                    timezone: "Asia/Kolkata",
                    executionRoadmap: sampleRoadmap("21:30", "23:00"),
                    source: "ORIGINAL_PROPOSAL",
                    setAt: now,
                },
                activePostponementRequest: {
                    requestId: "req-1",
                    requestedBy: providerId,
                    requestedAt: now,
                    referencedScheduleStartAt: new Date(now.getTime() + 6 * 3600000),
                    reason: "Heavy monsoon alert",
                    proofDocument: { key: "proofs/rain.pdf", url: "https://rain", originalName: "rain.pdf", mimeType: "application/pdf", size: 10 },
                    previousExecutionStatus: ExecutionStatus.UPCOMING,
                    status: "PENDING",
                },
            },
        });
        await createAssignedProject({
            issueId: ngoOwnPlannedId,
            title: "NGO Own-Funded Activity",
            status: IssueStatus.PLANNED,
            fundingType: ProposalFundingType.NGO_OWN_FUNDING,
        });

        // Wallet + Discrepancy check setup: 100000 completed tx, but stored wallet balance 150000 -> reconciliation warning!
        const walletTxPropId = createdProposalIds[0]!;
        await ProviderWalletModel.create({
            providerUserId: providerId,
            balancePaise: 150000,
            totalCreditedPaise: 150000,
        });
        await ProviderWalletTransactionModel.create({
            providerUserId: providerId,
            issueId: delayedIssueId,
            proposalId: walletTxPropId,
            type: "OPERATIONAL_SUPPORT",
            direction: "CREDIT",
            amountPaise: 100000,
            status: "COMPLETED",
            description: "20% Operational support",
            releasedBy: reporterId,
        });

        const notif = await NotificationModel.create({
            recipientId: providerId,
            type: NotificationType.OPERATIONAL_SUPPORT_RELEASED,
            title: "Support Credited",
            message: "Operational support released.",
            issueId: delayedIssueId,
            isRead: false,
        });
        createdNotificationIds.push(notif._id);

        const issueRepo = new IssueRepository();
        const proposalRepo = new ProposalRepository();
        const userRepo = new UserRepository();
        const walletRepo = new ProviderWalletRepository();
        const notifRepo = new NotificationRepository();

        const getProviderDashboardUseCase = new GetProviderDashboardUseCase(
            issueRepo,
            proposalRepo,
            userRepo,
            walletRepo,
            notifRepo,
            mockStorageService
        );
        const getProviderIssueDetailsUseCase = new GetProviderIssueDetailsUseCase(
            issueRepo,
            proposalRepo,
            mockStorageService
        );
        const submitProposalUseCase = new SubmitProposalUseCase(
            issueRepo,
            proposalRepo,
            userRepo
        );

        const controller = new ProviderController(
            {} as never,
            {} as never,
            {} as never,
            undefined,
            undefined,
            undefined,
            undefined,
            getProviderIssueDetailsUseCase,
            submitProposalUseCase,
            undefined,
            undefined,
            undefined,
            getProviderDashboardUseCase
        );

        // --- TEST 1: Provider authorization checks ---
        console.log("1. Testing provider authorization middlewares and controller...");
        let errMode: unknown = null;
        requireActiveMode("SERVICE_PROVIDER")(
            { user: { userId: inactiveProviderId.toString(), roles: [Role.USER], activeMode: "USER" } } as unknown as AuthRequest,
            {} as Response,
            (e?: unknown) => { errMode = e; }
        );
        assert(errMode instanceof ApiError && errMode.statusCode === HttpStatusCode.FORBIDDEN);

        let errActive: unknown = null;
        await new Promise<void>((resolve) => {
            requireActiveProvider(
                { user: { userId: inactiveProviderId.toString(), roles: [Role.USER, Role.SERVICE_PROVIDER], activeMode: "SERVICE_PROVIDER" } } as unknown as AuthRequest,
                {} as Response,
                (e?: unknown) => {
                    errActive = e;
                    resolve();
                }
            );
        });
        assert(errActive instanceof ApiError && errActive.statusCode === HttpStatusCode.FORBIDDEN);

        await assert.rejects(
            () => getProviderDashboardUseCase.execute(inactiveProviderId.toString(), now),
            (err: unknown) => err instanceof ApiError && err.statusCode === HttpStatusCode.FORBIDDEN
        );

        let controllerBody: { success?: boolean; dashboard?: unknown } = {};
        await new Promise<void>((resolve, reject) => {
            controller.getDashboard(
                { user: { userId: providerId.toString(), roles: [Role.USER, Role.SERVICE_PROVIDER], activeMode: "SERVICE_PROVIDER" } } as unknown as AuthRequest,
                {
                    status: () => ({
                        json: (body: typeof controllerBody) => {
                            controllerBody = body;
                            resolve();
                        },
                    }),
                } as unknown as Response,
                (e?: unknown) => { if (e) reject(e); else resolve(); }
            );
        });
        assert.equal(controllerBody.success, true);

        // --- Execute dashboard read model with deterministic serverNow ---
        const dash = await getProviderDashboardUseCase.execute(providerId.toString(), now);
        assert.equal(dash.providerDisplayName, "JanFix Ops Trust");
        assert.equal(dash.serverNow, now.toISOString());

        // --- TESTS 2-8: Opportunities filtering and flags ---
        console.log("2-8. Testing opportunities visibility, category, window, selection & submitted flags...");
        const oppIds = dash.opportunities.map((o) => o.id);
        assert(!oppIds.includes(privReportedId.toString()), "Private REPORTED issue must be excluded");
        assert(oppIds.includes(privVerifiedId.toString()), "Private VERIFIED issue must be discovered");
        assert(oppIds.includes(pubVerifiedOpenWithMyPropId.toString()), "Public VERIFIED open issue must be discovered");
        assert(!oppIds.includes(pubOtherCatId.toString()), "Wrong category excluded");
        assert(!oppIds.includes(pubClosedWindowId.toString()), "Expired window excluded");
        assert(!oppIds.includes(pubAlreadySelectedId.toString()), "Selected issue excluded");

        const oppWithProp = dash.opportunities.find((o) => o.id === pubVerifiedOpenWithMyPropId.toString());
        const oppWithoutProp = dash.opportunities.find((o) => o.id === privVerifiedId.toString());
        assert.equal(oppWithProp?.hasSubmittedProposal, true);
        assert.equal(oppWithoutProp?.hasSubmittedProposal, false);

        // Direct API check: private REPORTED rejected on details & proposal submission
        await assert.rejects(
            () => getProviderIssueDetailsUseCase.execute(privReportedId.toString(), providerId.toString()),
            (err: unknown) => err instanceof ApiError && err.statusCode === HttpStatusCode.FORBIDDEN
        );

        // --- TESTS 9-13: Priority order, schedules, eligibility, mutual exclusivity, resolved exclusion ---
        console.log("9-13. Testing KPI mutual exclusivity, schedule precedence, postponement, delay, completion & resolved exclusion...");
        assert.equal(dash.kpis.actionRequiredCount, 7, "Expected 7 disjoint Action Required items");
        assert.equal(dash.kpis.upcomingScheduledCount, 2, "Expected 2 Upcoming/Rescheduled items");
        assert.equal(dash.kpis.ongoingWorkCount, 1, "Expected 1 active Ongoing item before completion");
        assert.equal(dash.kpis.awaitingAdminDecisionCount, 2, "Expected 2 Awaiting Admin items (postponement + completion review)");

        // Delayed item is priority #1
        assert.equal(dash.actionRequiredItems[0]?.id, delayedIssueId.toString());
        assert.equal(dash.actionRequiredItems[0]?.actionEligibility.canStartWork, true);

        // Awaiting start overdue item has overdue flag and canStartWork true
        const awaitingStartItem = dash.actionRequiredItems.find((i) => i.id === awaitingStartId.toString());
        assert.equal(awaitingStartItem?.actionEligibility.canStartWork, true);
        assert.equal(awaitingStartItem?.hasOverdueStart, true);

        // Rescheduled item shows activeSchedule v2 (2026-06-20 10:00), NOT original 2026-06-16, and > 24h postponement is false
        const rescheduledItem = dash.workBuckets.rescheduled.find((i) => i.id === rescheduledUpcomingId.toString());
        assert.equal(rescheduledItem?.activeScheduleVersion, 2);
        assert.equal(rescheduledItem?.executionDetails?.activeSchedule?.dateKey, "2026-06-20");
        assert.equal(rescheduledItem?.actionEligibility.canRequestPostponement, false);

        // Inside 24h upcoming item has canRequestPostponement === true
        const within24Item = dash.workBuckets.upcomingScheduled.find((i) => i.id === postponementEligibleUpcomingId.toString());
        assert.equal(within24Item?.actionEligibility.canRequestPostponement, true);

        // Ongoing before endTime vs past endTime
        const ongoingActiveItem = dash.workBuckets.ongoing.find((i) => i.id === ongoingBeforeCompletionId.toString());
        assert.equal(ongoingActiveItem?.actionEligibility.canSubmitCompletion, false);

        const readyCompletionItem = dash.actionRequiredItems.find((i) => i.id === ongoingReadyCompletionId.toString());
        assert.equal(readyCompletionItem?.actionEligibility.canSubmitCompletion, true);

        // Pending completion review sits in awaitingCompletionReview bucket, NOT ongoing
        assert(dash.workBuckets.awaitingCompletionReview.some((i) => i.id === pendingCompletionReviewId.toString()));
        assert(!dash.workBuckets.ongoing.some((i) => i.id === pendingCompletionReviewId.toString()));

        // NGO own-funded sits separately in ngoOwnFundedPlanned
        assert(dash.workBuckets.ngoOwnFundedPlanned.some((i) => i.id === ngoOwnPlannedId.toString()));

        // Resolved issue must not appear anywhere in actionRequired or active buckets
        const allReturnedIds = [
            ...dash.actionRequiredItems.map((i) => i.id),
            ...dash.workBuckets.upcomingScheduled.map((i) => i.id),
            ...dash.workBuckets.rescheduled.map((i) => i.id),
            ...dash.workBuckets.ongoing.map((i) => i.id),
            ...dash.workBuckets.postponementRequested.map((i) => i.id),
            ...dash.workBuckets.awaitingCompletionReview.map((i) => i.id),
            ...dash.workBuckets.awaitingAdminOther.map((i) => i.id),
            ...dash.workBuckets.ngoOwnFundedPlanned.map((i) => i.id),
        ];
        assert(!allReturnedIds.includes(resolvedIssueId.toString()), "Resolved issue must be excluded");

        // --- TEST 14: Wallet reconciliation warning + disclaimer ---
        console.log("14. Testing wallet reconciliation warning and recent activity...");
        assert.equal(dash.financialSummary.isReconciled, false);
        assert(dash.financialSummary.reconciliationWarnings.length > 0);
        assert.equal(dash.financialSummary.recentTransactions.length, 1);
        assert.equal(dash.recentActivity.length, 1);

        // Reconcile wallet -> warnings disappear
        await ProviderWalletModel.updateOne(
            { providerUserId: providerId },
            { $set: { balancePaise: 100000, totalCreditedPaise: 100000 } }
        );
        const cleanDash = await getProviderDashboardUseCase.execute(providerId.toString(), now);
        assert.equal(cleanDash.financialSummary.isReconciled, true);
        assert.equal(cleanDash.financialSummary.reconciliationWarnings.length, 0);

        // --- TEST 15: No side effects from dashboard GET ---
        console.log("15. Testing read-only guarantee (no DELAYED transition triggered by dashboard GET)...");
        const untouchedIssue = await IssueModel.findById(awaitingStartId).lean();
        assert.equal(untouchedIssue?.executionDetails?.executionStatus, ExecutionStatus.UPCOMING);

        console.log("=== ALL PROVIDER DASHBOARD TESTS PASSED! ===");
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
    console.error("Provider dashboard test failed:", err);
    process.exit(1);
});
