import { Types } from "mongoose";
import type { IGetProviderDashboardUseCase } from "../usecase interfaces/provider/IGetProviderDashboardUseCase.ts";
import type { IIssueRepository } from "../../../domain/interface/IIssueRepository.ts";
import type { IProposalRepository } from "../../../domain/interface/IProposalRepository.ts";
import type { IUserRepository } from "../../../domain/interface/IUserRepository.ts";
import type { IProviderWalletRepository } from "../../../domain/interface/IProviderWalletRepository.ts";
import type { INotificationRepository } from "../../../domain/interface/INotificationRepository.ts";
import type { IStorageService } from "../../services/IStorageService.ts";
import type {
    ProviderDashboardActivityDTO,
    ProviderDashboardDTO,
    ProviderDashboardOpportunityDTO,
    ProviderDashboardRecentTransactionDTO,
    ProviderDashboardWorkItemDTO,
    ProviderPriorityActionType,
    ProviderWorkBucketKey,
} from "../../dto/provider/ProviderDashboardDTO.ts";
import { IssueStatus } from "../../../domain/enums/IssueStatus.ts";
import { ExecutionStatus } from "../../../domain/enums/ExecutionStatus.ts";
import { ProposalFundingType } from "../../../domain/enums/ProposalFundingType.ts";
import { ProviderStatus } from "../../../domain/enums/ProviderStatus.ts";
import { IssueAppMapper } from "../../mappers/IssueAppMapper.ts";
import { ProposalAppMapper } from "../../mappers/ProposalAppMapper.ts";
import { refreshUploadedFileUrls } from "../../services/refreshUploadedFileUrls.ts";
import { GetProviderRevenueOverviewUseCase } from "./GetProviderRevenueOverviewUseCase.ts";
import ApiError from "../../../shared/utils/apiError.ts";
import { HttpStatusCode } from "../../../shared/enums/HttpStatusCode.ts";
import {
    WORK_POSTPONEMENT_WINDOW_MS,
    WORK_START_GRACE_PERIOD_MS,
    getEffectiveExecutionStatus,
    hasValidActiveSchedule,
    resolveScheduledCompletionAt,
    resolveScheduledStartAt,
} from "../../../shared/utils/workSchedule.ts";

export class GetProviderDashboardUseCase implements IGetProviderDashboardUseCase {
    private readonly _revenueOverviewUseCase: GetProviderRevenueOverviewUseCase;

    constructor(
        private readonly _issueRepository: IIssueRepository,
        private readonly _proposalRepository: IProposalRepository,
        private readonly _userRepository: IUserRepository,
        private readonly _walletRepository: IProviderWalletRepository,
        private readonly _notificationRepository: INotificationRepository,
        private readonly _storageService: IStorageService
    ) {
        this._revenueOverviewUseCase = new GetProviderRevenueOverviewUseCase(this._walletRepository);
    }

    async execute(
        providerUserId: string,
        serverNow: Date = new Date()
    ): Promise<ProviderDashboardDTO> {
        if (!providerUserId || !Types.ObjectId.isValid(providerUserId)) {
            throw new ApiError(HttpStatusCode.UNAUTHORIZED, "Invalid provider user ID.");
        }

        const providerUser = await this._userRepository.findById(providerUserId);
        if (!providerUser) {
            throw new ApiError(HttpStatusCode.NOT_FOUND, "Provider account not found.");
        }

        if (providerUser.providerProfile?.status?.providerStatus !== ProviderStatus.ACTIVE) {
            throw new ApiError(
                HttpStatusCode.FORBIDDEN,
                "Active service provider profile is required."
            );
        }

        const providerDisplayName =
            providerUser.providerProfile?.identity?.providerName || providerUser.fullName;
        const providerCategoryIds =
            providerUser.providerProfile?.workPreferences?.categoriesWillingToWork ?? [];

        const [
            selectedItems,
            opportunitiesPage,
            revenueOverview,
            walletTxPage,
            notificationsPage,
        ] = await Promise.all([
            this._issueRepository.findProviderSelectedIssuesWithProposal
                ? this._issueRepository.findProviderSelectedIssuesWithProposal(providerUserId)
                : Promise.resolve([]),
            this._issueRepository.findProviderIssues(1, 6, providerCategoryIds, undefined, serverNow),
            this._revenueOverviewUseCase.execute(providerUserId),
            this._walletRepository.getTransactionsByProvider(providerUserId, 1, 3),
            this._notificationRepository.findByRecipientPaginated(providerUserId, 1, 8),
        ]);

        const opportunityIssueIds = opportunitiesPage.items
            .map((item) => item.id)
            .filter((id): id is string => Boolean(id));

        const [submittedOpportunityIds, opportunityProposalCounts] =
            opportunityIssueIds.length > 0
                ? await Promise.all([
                    this._proposalRepository.findSubmittedIssueIdsByProvider(
                        providerUserId,
                        opportunityIssueIds
                    ),
                    this._proposalRepository.countSubmittedForIssues(opportunityIssueIds),
                ])
                : [[], new Map<string, number>()];

        const submittedSet = new Set(submittedOpportunityIds);
        const urlCache = new Map<string, string>();
        const issueTitleMap = new Map<string, string>();

        const actionRequiredItems: ProviderDashboardWorkItemDTO[] = [];
        const upcomingScheduled: ProviderDashboardWorkItemDTO[] = [];
        const rescheduled: ProviderDashboardWorkItemDTO[] = [];
        const ongoing: ProviderDashboardWorkItemDTO[] = [];
        const postponementRequested: ProviderDashboardWorkItemDTO[] = [];
        const awaitingCompletionReview: ProviderDashboardWorkItemDTO[] = [];
        const awaitingAdminOther: ProviderDashboardWorkItemDTO[] = [];
        const ngoOwnFundedPlanned: ProviderDashboardWorkItemDTO[] = [];

        const nowMs = serverNow.getTime();

        for (const { issue, selectedProposal } of selectedItems) {
            if (!issue.id) continue;
            issueTitleMap.set(issue.id, issue.title);

            if (
                issue.status === IssueStatus.RESOLVED ||
                issue.status === IssueStatus.COMPLETED ||
                issue.status === IssueStatus.REJECTED
            ) {
                continue;
            }

            const fundingType =
                issue.fundingSnapshot?.fundingType ?? selectedProposal.fundingType;
            const isNgoOwnFunded = fundingType === ProposalFundingType.NGO_OWN_FUNDING;
            const hasOperationalSupport = Boolean(
                issue.fundingSnapshot?.operationalSupportReleasedAt
            );
            const hasActiveSchedule = hasValidActiveSchedule(issue.executionDetails);
            const isExecutionActivated = isNgoOwnFunded
                ? hasActiveSchedule
                : hasOperationalSupport;
            const execStatus = getEffectiveExecutionStatus(issue);

            const scheduledStart = resolveScheduledStartAt(
                issue,
                selectedProposal.executionRoadmap
            );
            let scheduledCompletion: Date | null;
            try {
                scheduledCompletion = resolveScheduledCompletionAt(
                    issue,
                    selectedProposal.executionRoadmap
                );
            } catch {
                scheduledCompletion = null;
            }

            const completionStatus = issue.executionDetails?.completionStatus;
            const hasActualStarted = Boolean(issue.executionDetails?.actualStartedAt);
            const isPostponementPending =
                execStatus === ExecutionStatus.POSTPONEMENT_REQUESTED ||
                issue.executionDetails?.activePostponementRequest?.status === "PENDING";

            const canStartWork = Boolean(
                issue.status === IssueStatus.PLANNED &&
                    isExecutionActivated &&
                    !hasActualStarted &&
                    (execStatus === ExecutionStatus.UPCOMING ||
                        execStatus === ExecutionStatus.RESCHEDULED ||
                        execStatus === ExecutionStatus.DELAYED) &&
                    scheduledStart &&
                    nowMs >= scheduledStart.getTime()
            );

            const canRequestPostponement = Boolean(
                issue.status === IssueStatus.PLANNED &&
                    isExecutionActivated &&
                    !isPostponementPending &&
                    (execStatus === ExecutionStatus.UPCOMING ||
                        execStatus === ExecutionStatus.RESCHEDULED) &&
                    scheduledStart &&
                    nowMs >= scheduledStart.getTime() - WORK_POSTPONEMENT_WINDOW_MS &&
                    nowMs < scheduledStart.getTime()
            );

            const canReschedule = Boolean(
                issue.status === IssueStatus.PLANNED &&
                    (isNgoOwnFunded || hasOperationalSupport) &&
                    execStatus === ExecutionStatus.POSTPONED
            );

            const canSubmitCompletion = Boolean(
                issue.status === IssueStatus.PLANNED &&
                    completionStatus !== "PENDING" &&
                    execStatus === ExecutionStatus.ONGOING &&
                    hasActualStarted &&
                    scheduledCompletion &&
                    nowMs >= scheduledCompletion.getTime()
            );

            const canSubmitExpectedStartDate = Boolean(
                (!isNgoOwnFunded &&
                    issue.status === IssueStatus.GOAL_REACHED &&
                    !issue.executionDetails?.expectedStartDate) ||
                    (isNgoOwnFunded &&
                        issue.status === IssueStatus.PLANNED &&
                        !hasActiveSchedule &&
                        !hasActualStarted &&
                        execStatus !== ExecutionStatus.POSTPONED &&
                        execStatus !== ExecutionStatus.POSTPONEMENT_REQUESTED &&
                        execStatus !== ExecutionStatus.DELAYED &&
                        !completionStatus)
            );

            const canManageNoc = Boolean(
                issue.status === IssueStatus.PERMISSION_PENDING &&
                    (!issue.permissionReview?.document?.url ||
                        issue.permissionReview.status === "REJECTED")
            );

            const hasOverdueStart = Boolean(
                issue.status === IssueStatus.PLANNED &&
                    isExecutionActivated &&
                    !hasActualStarted &&
                    !isPostponementPending &&
                    (execStatus === ExecutionStatus.UPCOMING ||
                        execStatus === ExecutionStatus.RESCHEDULED) &&
                    scheduledStart &&
                    nowMs >= scheduledStart.getTime() + WORK_START_GRACE_PERIOD_MS
            );

            // Mutually exclusive operational classification
            let workBucket: ProviderWorkBucketKey;
            let priorityRank: number | undefined;
            let priorityActionType: ProviderPriorityActionType | undefined;
            let nextActionLabel: string | undefined;
            let linkTo: string;

            if (issue.status === IssueStatus.PERMISSION_PENDING) {
                if (canManageNoc) {
                    workBucket = "ACTION_REQUIRED";
                    priorityRank = 6;
                    priorityActionType = "NOC_REQUIRED";
                    nextActionLabel =
                        issue.permissionReview?.status === "REJECTED"
                            ? "Resubmit Authority NOC"
                            : "Upload Authority NOC";
                    linkTo = "/provider/noc-management?nocStatus=NOT_SUBMITTED";
                } else {
                    workBucket = "AWAITING_ADMIN_OTHER";
                    nextActionLabel = "NOC Awaiting Admin Approval";
                    linkTo = "/provider/noc-management?nocStatus=SUBMITTED";
                }
            } else if (
                isNgoOwnFunded &&
                issue.status === IssueStatus.PLANNED &&
                !hasActiveSchedule &&
                !hasActualStarted &&
                execStatus !== ExecutionStatus.POSTPONED &&
                execStatus !== ExecutionStatus.POSTPONEMENT_REQUESTED &&
                execStatus !== ExecutionStatus.DELAYED &&
                completionStatus !== "PENDING" &&
                completionStatus !== "REJECTED"
            ) {
                workBucket = "NGO_OWN_FUNDED_PLANNED";
                nextActionLabel = "Set Expected Start Date";
                linkTo = `/provider/issues/${issue.id}`;
            } else if (issue.status === IssueStatus.FUNDRAISING) {
                workBucket = "FUNDRAISING";
                nextActionLabel = "Fundraising in Progress";
                linkTo = `/provider/issues/${issue.id}`;
            } else if (issue.status === IssueStatus.GOAL_REACHED) {
                if (canSubmitExpectedStartDate) {
                    workBucket = "ACTION_REQUIRED";
                    priorityRank = 5;
                    priorityActionType = "EXPECTED_START_DATE_REQUIRED";
                    nextActionLabel = "Submit Expected Start Date";
                    linkTo = "/provider/goal-reached";
                } else {
                    workBucket = "AWAITING_ADMIN_OTHER";
                    nextActionLabel = "Awaiting Operational Support Release";
                    linkTo = "/provider/goal-reached";
                }
            } else {
                // PLANNED (community-funded) or legacy ONGOING
                if (completionStatus === "PENDING") {
                    workBucket = "AWAITING_COMPLETION_REVIEW";
                    nextActionLabel = "Awaiting Admin Completion Review";
                    linkTo = "/provider/assigned-work?executionStatus=ONGOING";
                } else if (completionStatus === "REJECTED") {
                    workBucket = "ACTION_REQUIRED";
                    priorityRank = 4;
                    priorityActionType = "COMPLETION_PROOF_UPDATE";
                    nextActionLabel = "Resubmit Completion Proof";
                    linkTo = "/provider/assigned-work?executionStatus=ONGOING";
                } else if (isPostponementPending) {
                    workBucket = "POSTPONEMENT_REQUESTED";
                    nextActionLabel = "Postponement Request Pending Admin Review";
                    linkTo = "/provider/assigned-work?executionStatus=POSTPONEMENT_REQUESTED";
                } else if (execStatus === ExecutionStatus.DELAYED) {
                    workBucket = "ACTION_REQUIRED";
                    priorityRank = 1;
                    priorityActionType = "DELAYED_WORK";
                    nextActionLabel = "Start Delayed Work";
                    linkTo = "/provider/assigned-work?executionStatus=DELAYED";
                } else if (execStatus === ExecutionStatus.POSTPONED) {
                    workBucket = "ACTION_REQUIRED";
                    priorityRank = 3;
                    priorityActionType = "RESCHEDULE_REQUIRED";
                    nextActionLabel = "Submit Replacement Schedule";
                    linkTo = "/provider/assigned-work?executionStatus=POSTPONED";
                } else if (hasActualStarted && execStatus === ExecutionStatus.ONGOING) {
                    if (canSubmitCompletion) {
                        workBucket = "ACTION_REQUIRED";
                        priorityRank = 4;
                        priorityActionType = "COMPLETION_PROOF_REQUIRED";
                        nextActionLabel = "Submit Completion Proof";
                        linkTo = "/provider/assigned-work?executionStatus=ONGOING";
                    } else {
                        workBucket = "ONGOING";
                        nextActionLabel = scheduledCompletion
                            ? "Ongoing Execution"
                            : "Work In Progress";
                        linkTo = "/provider/assigned-work?executionStatus=ONGOING";
                    }
                } else if (canStartWork) {
                    workBucket = "ACTION_REQUIRED";
                    priorityRank = 2;
                    priorityActionType = "START_WORK_REQUIRED";
                    nextActionLabel = "Start Work";
                    linkTo = `/provider/assigned-work?executionStatus=${execStatus ?? "UPCOMING"}`;
                } else if (scheduledStart && scheduledStart.getTime() > nowMs) {
                    if (execStatus === ExecutionStatus.RESCHEDULED) {
                        workBucket = "RESCHEDULED";
                        nextActionLabel = "Rescheduled Work";
                        linkTo = "/provider/assigned-work?executionStatus=RESCHEDULED";
                    } else {
                        workBucket = "UPCOMING_SCHEDULED";
                        nextActionLabel = "Scheduled Upcoming Work";
                        linkTo = "/provider/assigned-work?executionStatus=UPCOMING";
                    }
                } else {
                    workBucket = "AWAITING_ADMIN_OTHER";
                    nextActionLabel = "Awaiting Execution Update";
                    linkTo = `/provider/issues/${issue.id}`;
                }
            }

            const mapped = IssueAppMapper.toResponse(issue, {
                includeRejectionReason: false,
                includePrivateExecutionData: true,
            });

            const workItem: ProviderDashboardWorkItemDTO = {
                id: issue.id,
                title: issue.title,
                description: issue.description,
                category: issue.category,
                categoryName: issue.categoryName,
                location: issue.location,
                images: mapped.images.slice(0, 1),
                visibility: issue.visibility,
                isCommunityIssue: Boolean(issue.isCommunityIssue),
                status: issue.status,
                fundingType,
                createdBy: issue.createdBy,
                createdAt: issue.createdAt,
                updatedAt: issue.updatedAt,
                goalReachedAt: mapped.goalReachedAt,
                permissionReview: issue.permissionReview
                    ? {
                        authorityName: issue.permissionReview.authorityName,
                        status: issue.permissionReview.status,
                        submittedAt: issue.permissionReview.submittedAt instanceof Date
                            ? issue.permissionReview.submittedAt.toISOString()
                            : String(issue.permissionReview.submittedAt),
                        rejectionReason: issue.permissionReview.rejectionReason,
                    }
                    : undefined,
                executionDetails: mapped.executionDetails,
                selectedProposal: ProposalAppMapper.toPublicSelectedProposal(selectedProposal),
                scheduledStartAt: scheduledStart ? scheduledStart.toISOString() : undefined,
                scheduledCompletionAt: scheduledCompletion
                    ? scheduledCompletion.toISOString()
                    : undefined,
                activeScheduleVersion: issue.executionDetails?.activeSchedule?.version,
                priorityRank,
                priorityActionType,
                nextActionLabel,
                workBucket,
                actionEligibility: {
                    canStartWork,
                    canRequestPostponement,
                    canReschedule,
                    canSubmitCompletion,
                    canSubmitExpectedStartDate,
                    canManageNoc,
                },
                hasOverdueStart,
                linkTo,
            };

            switch (workBucket) {
                case "ACTION_REQUIRED":
                    actionRequiredItems.push(workItem);
                    break;
                case "UPCOMING_SCHEDULED":
                    upcomingScheduled.push(workItem);
                    break;
                case "RESCHEDULED":
                    rescheduled.push(workItem);
                    break;
                case "ONGOING":
                    ongoing.push(workItem);
                    break;
                case "POSTPONEMENT_REQUESTED":
                    postponementRequested.push(workItem);
                    break;
                case "AWAITING_COMPLETION_REVIEW":
                    awaitingCompletionReview.push(workItem);
                    break;
                case "AWAITING_ADMIN_OTHER":
                    awaitingAdminOther.push(workItem);
                    break;
                case "NGO_OWN_FUNDED_PLANNED":
                    ngoOwnFundedPlanned.push(workItem);
                    break;
                default:
                    break;
            }
        }

        // Priority sort: 1 (DELAYED) -> 2 (START) -> 3 (RESCHEDULE) -> 4 (COMPLETION) -> 5 (EXPECTED START) -> 6 (NOC), then earliest schedule
        actionRequiredItems.sort((a, b) => {
            const rankDiff = (a.priorityRank ?? 99) - (b.priorityRank ?? 99);
            if (rankDiff !== 0) return rankDiff;
            const aTime = a.scheduledStartAt ? new Date(a.scheduledStartAt).getTime() : Number.MAX_SAFE_INTEGER;
            const bTime = b.scheduledStartAt ? new Date(b.scheduledStartAt).getTime() : Number.MAX_SAFE_INTEGER;
            return aTime - bTime;
        });

        const sortByScheduleAsc = (a: ProviderDashboardWorkItemDTO, b: ProviderDashboardWorkItemDTO) => {
            const aTime = a.scheduledStartAt ? new Date(a.scheduledStartAt).getTime() : Number.MAX_SAFE_INTEGER;
            const bTime = b.scheduledStartAt ? new Date(b.scheduledStartAt).getTime() : Number.MAX_SAFE_INTEGER;
            return aTime - bTime;
        };
        upcomingScheduled.sort(sortByScheduleAsc);
        rescheduled.sort(sortByScheduleAsc);
        ongoing.sort((a, b) => {
            const aTime = a.scheduledCompletionAt ? new Date(a.scheduledCompletionAt).getTime() : Number.MAX_SAFE_INTEGER;
            const bTime = b.scheduledCompletionAt ? new Date(b.scheduledCompletionAt).getTime() : Number.MAX_SAFE_INTEGER;
            return aTime - bTime;
        });

        // Map opportunities with presigned thumbnail for first image only
        const opportunities: ProviderDashboardOpportunityDTO[] = await Promise.all(
            opportunitiesPage.items.map(async (issue) => {
                const firstImg = issue.images?.[0]
                    ? await refreshUploadedFileUrls([issue.images[0]], this._storageService, urlCache)
                    : [];
                return {
                    id: issue.id!,
                    title: issue.title,
                    description: issue.description,
                    category: issue.category,
                    categoryName: issue.categoryName,
                    location: issue.location,
                    visibility: issue.visibility,
                    status: issue.status,
                    proposalWindowStatus: issue.proposalWindowStatus,
                    proposalDeadlineAt: issue.proposalDeadlineAt
                        ? new Date(issue.proposalDeadlineAt).toISOString()
                        : undefined,
                    isCommunityIssue: Boolean(issue.isCommunityIssue),
                    hasSubmittedProposal: Boolean(issue.id && submittedSet.has(issue.id)),
                    proposalCount: issue.id ? (opportunityProposalCounts.get(issue.id) ?? 0) : 0,
                    images: firstImg,
                    createdAt: issue.createdAt
                        ? new Date(issue.createdAt).toISOString()
                        : serverNow.toISOString(),
                };
            })
        );

        const recentActivity: ProviderDashboardActivityDTO[] = notificationsPage.items.map((n) => ({
            id: n.id!,
            type: n.type,
            title: n.title,
            message: n.message,
            issueId: n.issueId,
            proposalId: n.proposalId,
            metadata: n.metadata,
            isRead: n.isRead,
            createdAt: n.createdAt ? new Date(n.createdAt).toISOString() : serverNow.toISOString(),
        }));

        const recentTransactions: ProviderDashboardRecentTransactionDTO[] =
            walletTxPage.transactions.map((tx) => ({
                id: tx.id,
                issueId: tx.issueId,
                issueTitle: issueTitleMap.get(tx.issueId) ?? "Civic Project",
                type: tx.type,
                amountPaise: tx.amountPaise,
                status: tx.status,
                description: tx.description,
                createdAt: tx.createdAt instanceof Date ? tx.createdAt.toISOString() : String(tx.createdAt),
            }));

        const upcomingScheduledCount = upcomingScheduled.length + rescheduled.length;
        const awaitingAdminDecisionCount =
            postponementRequested.length +
            awaitingCompletionReview.length +
            awaitingAdminOther.length;

        return {
            serverNow: serverNow.toISOString(),
            providerDisplayName,
            kpis: {
                actionRequiredCount: actionRequiredItems.length,
                upcomingScheduledCount,
                ongoingWorkCount: ongoing.length,
                awaitingAdminDecisionCount,
                walletBalancePaise: revenueOverview.wallet.balancePaise,
                completedWalletTransactionsCount:
                    revenueOverview.credited.completedTransactionsCount,
            },
            actionRequiredItems: actionRequiredItems.slice(0, 12),
            workBuckets: {
                upcomingScheduled: upcomingScheduled.slice(0, 8),
                rescheduled: rescheduled.slice(0, 8),
                ongoing: ongoing.slice(0, 8),
                postponementRequested: postponementRequested.slice(0, 8),
                awaitingCompletionReview: awaitingCompletionReview.slice(0, 8),
                awaitingAdminOther: awaitingAdminOther.slice(0, 8),
                ngoOwnFundedPlanned: ngoOwnFundedPlanned.slice(0, 6),
            },
            opportunities,
            recentActivity,
            financialSummary: {
                walletBalancePaise: revenueOverview.wallet.balancePaise,
                totalCreditedPaise: revenueOverview.credited.totalCreditedPaise,
                completedWalletTransactionsCount:
                    revenueOverview.credited.completedTransactionsCount,
                expectedRemainingReleasesPaise:
                    revenueOverview.expectedReleases.totalRemainingCommunityAllocationPaise,
                expectedOperationalSupportPaise:
                    revenueOverview.expectedReleases.expectedOperationalSupportPaise,
                expectedCompletionReleasePaise:
                    revenueOverview.expectedReleases.expectedCompletionReleasePaise,
                isReconciled: revenueOverview.reconciliation.isReconciled,
                reconciliationWarnings: revenueOverview.reconciliation.isReconciled
                    ? []
                    : revenueOverview.reconciliation.warnings,
                recentTransactions,
                disclaimer:
                    "Internal JanFix wallet credits only — bank/UPI withdrawals are not supported.",
            },
        };
    }
}
