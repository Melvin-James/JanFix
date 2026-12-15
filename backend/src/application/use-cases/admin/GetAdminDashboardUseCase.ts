import type { IGetAdminDashboardUseCase } from "../usecase interfaces/admin/IGetAdminDashboardUseCase.ts";
import type { IIssueRepository } from "../../../domain/interface/IIssueRepository.ts";
import type { IStorageService } from "../../services/IStorageService.ts";
import type {
    AdminDashboardActivityItemDTO,
    AdminDashboardClosedProposalWindowDTO,
    AdminDashboardCompletionReviewDTO,
    AdminDashboardDTO,
    AdminDashboardExceptionItemDTO,
    AdminDashboardNgoExecutionItemDTO,
    AdminDashboardPostponementRequestDTO,
    AdminDashboardReadyReleaseDTO,
    AdminDashboardReportedIssueDTO,
} from "../../dto/admin/AdminDashboardDTO.ts";
import { ApplicationStatus } from "../../../domain/enums/ApplicationStatus.ts";
import { ExecutionStatus } from "../../../domain/enums/ExecutionStatus.ts";
import { NotificationType } from "../../../domain/enums/NotificationType.ts";
import { ProposalFundingType } from "../../../domain/enums/ProposalFundingType.ts";
import { refreshUploadedFileUrl } from "../../services/refreshUploadedFileUrls.ts";
import {
    getIssueInteractionDeadline,
    isIssueEligibleForReview,
} from "../../../shared/utils/issueEligibility.ts";
import { hasValidActiveSchedule } from "../../../shared/utils/workSchedule.ts";

function notificationTypeToEventKeySuffix(type: NotificationType): string | null {
    switch (type) {
        case NotificationType.PROPOSAL_SELECTED:
        case NotificationType.REPORTER_PROPOSAL_SELECTED:
            return "PROPOSAL_SELECTED";
        case NotificationType.PERMISSION_SUBMITTED:
            return "PERMISSION_SUBMITTED";
        case NotificationType.PERMISSION_APPROVED:
        case NotificationType.PERMISSION_REJECTED:
            return "PERMISSION_DECISION";
        case NotificationType.OPERATIONAL_SUPPORT_RELEASED:
            return "OPERATIONAL_RELEASE";
        case NotificationType.WORK_POSTPONEMENT_REQUESTED:
            return "POSTPONEMENT_REQUESTED";
        case NotificationType.WORK_POSTPONEMENT_APPROVED:
        case NotificationType.WORK_POSTPONEMENT_REJECTED:
            return "POSTPONEMENT_DECISION";
        case NotificationType.WORK_RESCHEDULED:
            return "WORK_RESCHEDULED";
        case NotificationType.WORK_STARTED:
            return "WORK_STARTED";
        case NotificationType.COMPLETION_PROOF_SUBMITTED:
            return "COMPLETION_SUBMITTED";
        case NotificationType.COMPLETION_PROOF_REJECTED:
            return "COMPLETION_DECISION";
        case NotificationType.ISSUE_RESOLVED:
            return "ISSUE_RESOLVED";
        case NotificationType.GOAL_REACHED:
            return "GOAL_REACHED";
        case NotificationType.EXPECTED_START_DATE_SUBMITTED:
            return "EXPECTED_START_DATE";
        case NotificationType.WORK_DELAYED:
            return "WORK_DELAYED";
        default:
            return null;
    }
}

function toIso(val: Date | string | undefined): string {
    if (!val) return new Date().toISOString();
    return val instanceof Date ? val.toISOString() : new Date(val).toISOString();
}

export class GetAdminDashboardUseCase implements IGetAdminDashboardUseCase {
    constructor(
        private readonly _issueRepository: IIssueRepository,
        private readonly _storageService: IStorageService
    ) {}

    async execute(serverNow: Date = new Date()): Promise<AdminDashboardDTO> {
        if (!this._issueRepository.getAdminDashboardRawSummary) {
            throw new Error("Admin dashboard repository summary method not implemented.");
        }
        const raw = await this._issueRepository.getAdminDashboardRawSummary(serverNow);
        const nowMs = serverNow.getTime();
        const urlCache = new Map<string, string>();

        // 1. Recent Reported Issues (eligible oldest first, then in-interaction-window)
        const recentReportedIssues: AdminDashboardReportedIssueDTO[] =
            raw.recentReportedItems.map(({ issue, reporterName, reporterEmail, categoryName }) => {
                const createdAt = issue.createdAt ? new Date(issue.createdAt) : serverNow;
                const eligible = isIssueEligibleForReview(createdAt, serverNow);
                const eligibleAt = getIssueInteractionDeadline(createdAt);
                const remainingMs = Math.max(0, eligibleAt.getTime() - nowMs);
                const elapsedMs = Math.max(0, nowMs - createdAt.getTime());

                return {
                    id: issue.id || "",
                    title: issue.title,
                    visibility: issue.visibility,
                    categoryName,
                    location: issue.location,
                    reporterName,
                    reporterEmail,
                    createdAt: createdAt.toISOString(),
                    elapsedMs,
                    isReviewEligible: eligible,
                    reviewEligibleAt: eligibleAt.toISOString(),
                    remainingInteractionMs: remainingMs,
                    linkTo: `/admin/issues/${issue.id || ""}`,
                };
            });

        // 2. Closed Proposal Windows (awaiting selection vs zero-proposal expired)
        const mapClosedWindow = (
            item: AdminDashboardDTO["closedProposalWindows"]["awaitingSelection"][number] extends infer _
                ? typeof raw.closedWindowsAwaitingSelection[number]
                : never,
            hasProposals: boolean
        ): AdminDashboardClosedProposalWindowDTO => {
            const deadline = new Date(item.proposalDeadlineAt);
            return {
                issueId: item.issueId,
                title: item.title,
                categoryName: item.categoryName,
                submittedProposalCount: item.submittedProposalCount,
                proposalDeadlineAt: deadline.toISOString(),
                timeSinceDeadlineMs: Math.max(0, nowMs - deadline.getTime()),
                hasProposals,
                selectionStatusLabel: hasProposals
                    ? "Awaiting Selection"
                    : "No Proposals Received",
                linkTo: hasProposals
                    ? `/admin/proposals/issues/${item.issueId}`
                    : `/admin/issues/${item.issueId}`,
            };
        };

        const closedAwaitingSelection = raw.closedWindowsAwaitingSelection.map((item) =>
            mapClosedWindow(item, true)
        );
        const closedNoProposals = raw.closedWindowsNoProposals.map((item) =>
            mapClosedWindow(item, false)
        );

        // 3. Ready for Operational Support Release (top 5, saved funding snapshot values only)
        const readyForOperationalRelease: AdminDashboardReadyReleaseDTO[] =
            raw.readyForOperationalReleaseItems.map(({ issue, selectedProposal, providerUser }) => {
                const providerName =
                    providerUser?.providerProfile?.identity?.providerName ||
                    providerUser?.fullName ||
                    "Selected Provider";
                const budgetPaise =
                    issue.fundingSnapshot?.providerBudgetPaise ??
                    selectedProposal.totalBudgetPaise ??
                    0;
                const opSupportPaise = issue.fundingSnapshot?.operationalSupportPaise ?? 0;

                return {
                    issueId: issue.id || "",
                    title: issue.title,
                    categoryName: issue.categoryName,
                    selectedProviderId: selectedProposal.providerId,
                    selectedProviderName: providerName,
                    providerBudgetPaise: budgetPaise,
                    operationalSupportPaise: opSupportPaise,
                    goalReachedAt: issue.goalReachedAt
                        ? toIso(issue.goalReachedAt)
                        : undefined,
                    expectedStartDate: issue.executionDetails?.expectedStartDate
                        ? toIso(issue.executionDetails.expectedStartDate)
                        : undefined,
                    linkTo: `/admin/provider-releases?tab=ready&issueId=${issue.id || ""}`,
                };
            });

        // 4. Execution Oversight — Postponement Requests
        const postponementRequests: AdminDashboardPostponementRequestDTO[] =
            raw.postponementRequests.map(({ issue, selectedProposal, providerUser }) => {
                const activeReq = issue.executionDetails?.activePostponementRequest;
                const providerName =
                    providerUser?.providerProfile?.identity?.providerName ||
                    providerUser?.fullName ||
                    "Selected Provider";
                const rawReason = activeReq?.reason ?? "";
                const reasonPreview =
                    rawReason.length > 140 ? `${rawReason.slice(0, 137)}...` : rawReason;
                const refStart =
                    activeReq?.referencedScheduleStartAt ??
                    issue.executionDetails?.activeSchedule?.scheduledStartAt ??
                    issue.updatedAt ??
                    serverNow;

                return {
                    issueId: issue.id || "",
                    title: issue.title,
                    categoryName: issue.categoryName,
                    providerId: selectedProposal.providerId,
                    providerName,
                    referencedScheduledStartAt: toIso(refStart),
                    requestedAt: toIso(activeReq?.requestedAt ?? issue.updatedAt ?? serverNow),
                    reasonPreview,
                    hasProofDocument: Boolean(
                        activeReq?.proofDocument?.key || activeReq?.proofDocument?.url
                    ),
                    linkTo: `/admin/provider-releases?tab=awaiting&executionStatus=POSTPONEMENT_REQUESTED&issueId=${issue.id || ""}`,
                };
            });

        // 5. Awaiting Completion Review (top 5, community + NGO own-funded)
        const completionReviews: AdminDashboardCompletionReviewDTO[] = await Promise.all(
            raw.awaitingCompletionReviews.map(async ({ issue, selectedProposal, providerUser }) => {
                const proofs = issue.executionDetails?.completionProofs ?? [];
                const firstProof = proofs[0];
                let firstProofThumbnailUrl: string | undefined;

                // Sign ONLY the first visible thumbnail using existing authorized S3 storage service
                if (firstProof?.key) {
                    try {
                        const signed = await refreshUploadedFileUrl(
                            firstProof,
                            this._storageService,
                            urlCache
                        );
                        firstProofThumbnailUrl = signed?.url;
                    } catch {
                        firstProofThumbnailUrl = undefined;
                    }
                }

                const fundingType =
                    issue.fundingSnapshot?.fundingType ??
                    selectedProposal.fundingType ??
                    ProposalFundingType.COMMUNITY_FUNDING;
                const submittedAt =
                    issue.executionDetails?.completionSubmittedAt ??
                    issue.updatedAt ??
                    serverNow;
                const submittedDate = new Date(submittedAt);
                const providerName =
                    providerUser?.providerProfile?.identity?.providerName ||
                    providerUser?.fullName ||
                    "Selected Provider";

                return {
                    issueId: issue.id || "",
                    title: issue.title,
                    fundingType,
                    selectedProviderId: selectedProposal.providerId,
                    selectedProviderName: providerName,
                    completionSubmittedAt: submittedDate.toISOString(),
                    proofCount: proofs.length,
                    firstProofThumbnailUrl,
                    waitingDurationMs: Math.max(0, nowMs - submittedDate.getTime()),
                    executionStatus: issue.executionDetails?.executionStatus,
                    linkTo:
                        fundingType === ProposalFundingType.NGO_OWN_FUNDING
                            ? `/admin/issues/${issue.id || ""}`
                            : `/admin/provider-releases?tab=awaiting&completionStatus=PENDING&issueId=${issue.id || ""}`,
                };
            })
        );

        // 6. NGO Own-Funded PLANNED Execution (read-only separation; never invent schedules)
        const ngoOwnFundedItems: AdminDashboardNgoExecutionItemDTO[] =
            raw.ngoOwnFundedPlannedItems.map(({ issue, providerUser }) => {
                const providerName =
                    providerUser?.providerProfile?.identity?.providerName ||
                    providerUser?.fullName ||
                    "NGO Provider";
                const hasSchedule = hasValidActiveSchedule(issue.executionDetails);

                return {
                    issueId: issue.id || "",
                    title: issue.title,
                    categoryName: issue.categoryName,
                    providerName,
                    participationMode: undefined,
                    permissionApprovedAt: issue.permissionApprovedAt
                        ? toIso(issue.permissionApprovedAt)
                        : undefined,
                    completionStatus: issue.executionDetails?.completionStatus,
                    scheduleNote: hasSchedule
                        ? "Active schedule recorded on project"
                        : "Own-funded project (awaiting NGO execution; no separate scheduling record configured)",
                    scheduledStartAt: hasSchedule
                        ? toIso(issue.executionDetails?.activeSchedule?.scheduledStartAt)
                        : undefined,
                    linkTo: `/admin/issues/${issue.id || ""}`,
                };
            });

        // 7. Delayed & Exceptional Projects (deduplicated KPI + actionable list)
        const exceptions: AdminDashboardExceptionItemDTO[] = [];
        const uniqueExceptionIssueIds = new Set<string>();

        for (const issue of raw.delayedItems) {
            if (!issue.id) continue;
            uniqueExceptionIssueIds.add(issue.id);
            exceptions.push({
                id: `DELAYED:${issue.id}`,
                type: "DELAYED_EXECUTION",
                title: issue.title,
                subtitle: "Execution entered DELAYED status after scheduled start grace window.",
                issueId: issue.id,
                status: issue.status,
                executionStatus: issue.executionDetails?.executionStatus ?? ExecutionStatus.DELAYED,
                linkTo: `/admin/provider-releases?tab=awaiting&executionStatus=DELAYED&issueId=${issue.id}`,
            });
        }

        for (const issue of raw.missingScheduleItems) {
            if (!issue.id) continue;
            uniqueExceptionIssueIds.add(issue.id);
            exceptions.push({
                id: `MISSING_SCHEDULE:${issue.id}`,
                type: "MISSING_ACTIVE_SCHEDULE",
                title: issue.title,
                subtitle:
                    "Operational support released, but active execution schedule start timestamp is missing.",
                issueId: issue.id,
                status: issue.status,
                executionStatus: issue.executionDetails?.executionStatus,
                linkTo: `/admin/provider-releases?tab=awaiting&executionStatus=MISSING_SCHEDULE&issueId=${issue.id}`,
            });
        }

        for (const rel of raw.releaseExceptionItems) {
            uniqueExceptionIssueIds.add(rel.issueId);
            if (rel.missingOperationalRelease) {
                exceptions.push({
                    id: `MISSING_OP_RELEASE:${rel.issueId}`,
                    type: "MISSING_OPERATIONAL_RELEASE",
                    title: rel.title,
                    subtitle: `Project is in ${rel.status} status without a completed operational support wallet credit.`,
                    issueId: rel.issueId,
                    status: rel.status,
                    linkTo: `/admin/issues/${rel.issueId}`,
                });
            }
            if (rel.missingCompletionRelease) {
                exceptions.push({
                    id: `MISSING_COMP_RELEASE:${rel.issueId}`,
                    type: "MISSING_COMPLETION_RELEASE",
                    title: rel.title,
                    subtitle: `Project is ${rel.status} without a completed final completion release transaction.`,
                    issueId: rel.issueId,
                    status: rel.status,
                    linkTo: `/admin/issues/${rel.issueId}`,
                });
            }
        }

        for (const wd of raw.walletDiscrepancyItems) {
            exceptions.push({
                id: `WALLET_DISCREPANCY:${wd.providerUserId}`,
                type: "WALLET_RECONCILIATION_DISCREPANCY",
                title: `${wd.providerName} — Wallet Reconciliation Discrepancy`,
                subtitle: wd.warnings[0] || "Stored wallet totals diverge from completed ledger transactions.",
                providerUserId: wd.providerUserId,
                discrepancyPaise: wd.discrepancyPaise,
                linkTo: `/admin/platform-revenue`,
            });
        }

        const totalExceptionIssuesCount = Math.max(
            uniqueExceptionIssueIds.size,
            raw.delayedCount,
            raw.missingScheduleCount
        );

        // 8. Platform-wide Recent Activity (multi-source + deduplicated)
        const activityCandidates: Array<{
            dedupeKey: string;
            item: AdminDashboardActivityItemDTO;
        }> = [];

        const pushCandidate = (dedupeKey: string, item: AdminDashboardActivityItemDTO) => {
            activityCandidates.push({ dedupeKey, item });
        };

        for (const iss of raw.activityRecords.issues) {
            const issueLink = `/admin/issues/${iss.id}`;
            pushCandidate(`ISSUE_REPORTED:${iss.id}`, {
                id: `ISSUE_REPORTED:${iss.id}`,
                kind: "ISSUE_REPORTED",
                title: "New Issue Reported",
                description: `"${iss.title}" was submitted (${iss.visibility.toLowerCase()}).`,
                timestamp: toIso(iss.createdAt),
                issueId: iss.id,
                linkTo: issueLink,
            });

            if (iss.proposalOpenedAt) {
                pushCandidate(`ISSUE_VERIFIED:${iss.id}`, {
                    id: `ISSUE_VERIFIED:${iss.id}`,
                    kind: "ISSUE_VERIFIED",
                    title: "Issue Verified",
                    description: `"${iss.title}" verified and opened for provider proposals.`,
                    timestamp: toIso(iss.proposalOpenedAt),
                    issueId: iss.id,
                    linkTo: issueLink,
                });
            }

            if (iss.proposalSelectedAt) {
                pushCandidate(`PROPOSAL_SELECTED:${iss.id}`, {
                    id: `PROPOSAL_SELECTED:${iss.id}`,
                    kind: "PROPOSAL_SELECTED",
                    title: "Proposal Selected",
                    description: `A service provider proposal was selected for "${iss.title}".`,
                    timestamp: toIso(iss.proposalSelectedAt),
                    issueId: iss.id,
                    linkTo: `/admin/proposals/issues/${iss.id}`,
                });
            }

            if (iss.permissionReviewedAt && iss.permissionReviewStatus) {
                pushCandidate(`PERMISSION_DECISION:${iss.id}`, {
                    id: `PERMISSION_DECISION:${iss.id}`,
                    kind: "PERMISSION_DECISION",
                    title:
                        iss.permissionReviewStatus === "APPROVED"
                            ? "Authority NOC Approved"
                            : "Authority NOC Rejected",
                    description: `Permission review ${iss.permissionReviewStatus.toLowerCase()} for "${iss.title}".`,
                    timestamp: toIso(iss.permissionReviewedAt),
                    issueId: iss.id,
                    linkTo: `/admin/noc-management`,
                });
            }

            if (iss.actualStartedAt) {
                pushCandidate(`WORK_STARTED:${iss.id}`, {
                    id: `WORK_STARTED:${iss.id}`,
                    kind: "WORK_STARTED",
                    title: "Work Started",
                    description: `Provider began field execution on "${iss.title}".`,
                    timestamp: toIso(iss.actualStartedAt),
                    issueId: iss.id,
                    linkTo: `/admin/provider-releases?tab=awaiting&executionStatus=ONGOING&issueId=${iss.id}`,
                });
            }

            if (iss.postponementRequestedAt) {
                const postTs = iss.postponementReviewedAt ?? iss.postponementRequestedAt;
                const postEventKey =
                    iss.postponementRequestStatus === "PENDING"
                        ? "POSTPONEMENT_REQUESTED"
                        : "POSTPONEMENT_DECISION";
                pushCandidate(`${postEventKey}:${iss.id}`, {
                    id: `${postEventKey}:${iss.id}:${toIso(postTs)}`,
                    kind: "POSTPONEMENT_EVENT",
                    title:
                        iss.postponementRequestStatus === "PENDING"
                            ? "Postponement Requested"
                            : `Postponement ${iss.postponementRequestStatus?.toLowerCase() ?? "updated"}`,
                    description: `Postponement update recorded for "${iss.title}".`,
                    timestamp: toIso(postTs),
                    issueId: iss.id,
                    linkTo: `/admin/provider-releases?tab=awaiting&issueId=${iss.id}`,
                });
            }

            if (iss.completionReviewedAt && iss.completionStatus) {
                pushCandidate(`COMPLETION_DECISION:${iss.id}`, {
                    id: `COMPLETION_DECISION:${iss.id}`,
                    kind: "COMPLETION_DECISION",
                    title:
                        iss.completionStatus === "APPROVED"
                            ? "Completion Proof Approved"
                            : "Completion Proof Rejected",
                    description: `Completion review ${iss.completionStatus.toLowerCase()} for "${iss.title}".`,
                    timestamp: toIso(iss.completionReviewedAt),
                    issueId: iss.id,
                    linkTo: issueLink,
                });
            } else if (iss.completionSubmittedAt && iss.completionStatus === "PENDING") {
                pushCandidate(`COMPLETION_SUBMITTED:${iss.id}`, {
                    id: `COMPLETION_SUBMITTED:${iss.id}`,
                    kind: "COMPLETION_DECISION",
                    title: "Completion Proof Submitted",
                    description: `Completion proof uploaded for "${iss.title}" and awaiting review.`,
                    timestamp: toIso(iss.completionSubmittedAt),
                    issueId: iss.id,
                    linkTo: `/admin/provider-releases?tab=awaiting&completionStatus=PENDING&issueId=${iss.id}`,
                });
            }

            if (iss.resolvedAt) {
                pushCandidate(`ISSUE_RESOLVED:${iss.id}`, {
                    id: `ISSUE_RESOLVED:${iss.id}`,
                    kind: "ISSUE_RESOLVED",
                    title: "Project Resolved",
                    description: `"${iss.title}" marked RESOLVED.`,
                    timestamp: toIso(iss.resolvedAt),
                    issueId: iss.id,
                    linkTo: issueLink,
                });
            }
        }

        for (const tx of raw.activityRecords.walletTransactions) {
            const eventKind =
                tx.type === "OPERATIONAL_SUPPORT" ? "OPERATIONAL_RELEASE" : "COMPLETION_RELEASE";
            pushCandidate(`${eventKind}:${tx.issueId}`, {
                id: `TX:${tx.id}`,
                kind: eventKind,
                title:
                    tx.type === "OPERATIONAL_SUPPORT"
                        ? "Operational Support Released"
                        : "Final Completion Release Credited",
                description: `₹${(tx.amountPaise / 100).toLocaleString("en-IN")} credited for "${tx.issueTitle}".`,
                timestamp: toIso(tx.createdAt),
                issueId: tx.issueId,
                linkTo: `/admin/provider-releases?tab=history`,
            });
        }

        for (const app of raw.activityRecords.providerApplications) {
            const ts = app.reviewedAt ?? app.submittedAt;
            if (!ts) continue;
            const statusText =
                app.applicationStatus === ApplicationStatus.APPROVED
                    ? "Approved"
                    : app.applicationStatus === ApplicationStatus.REJECTED
                    ? "Rejected"
                    : "Submitted";
            pushCandidate(`PROVIDER_APPLICATION:${app.userId}:${app.applicationStatus}`, {
                id: `APP:${app.userId}:${app.applicationStatus}`,
                kind: "PROVIDER_APPLICATION",
                title: `Provider Application ${statusText}`,
                description: `${app.displayName} provider application is ${statusText.toLowerCase()}.`,
                timestamp: toIso(ts),
                linkTo: `/admin/provider-applications/${app.userId}`,
            });
        }

        for (const notif of raw.activityRecords.adminNotifications) {
            const mappedSuffix = notificationTypeToEventKeySuffix(notif.type);
            const dedupeKey =
                notif.issueId && mappedSuffix
                    ? `${mappedSuffix}:${notif.issueId}`
                    : `NOTIF:${notif.type}:${notif.issueId ?? notif.id}`;
            pushCandidate(dedupeKey, {
                id: `NOTIF:${notif.id}`,
                kind: "ADMIN_NOTIFICATION",
                title: notif.title,
                description: notif.message,
                timestamp: toIso(notif.createdAt),
                issueId: notif.issueId,
                linkTo: notif.issueId ? `/admin/issues/${notif.issueId}` : "/admin",
            });
        }

        // Deduplicate by semantic dedupeKey (earlier canonical domain records take priority over notifications)
        const dedupedMap = new Map<string, AdminDashboardActivityItemDTO>();
        for (const { dedupeKey, item } of activityCandidates) {
            if (!dedupedMap.has(dedupeKey)) {
                dedupedMap.set(dedupeKey, item);
            }
        }

        const recentActivity = Array.from(dedupedMap.values())
            .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
            .slice(0, 12);

        return {
            serverNow: serverNow.toISOString(),
            kpis: {
                awaitingVerification: {
                    totalCount:
                        raw.awaitingVerificationEligibleCount +
                        raw.awaitingVerificationInWindowCount,
                    eligibleCount: raw.awaitingVerificationEligibleCount,
                    inWindowCount: raw.awaitingVerificationInWindowCount,
                },
                closedProposalWindows: {
                    awaitingSelectionCount: raw.closedWindowsAwaitingSelectionCount,
                    zeroProposalExpiredCount: raw.closedWindowsZeroProposalsCount,
                },
                nocReviewsPendingCount: raw.nocReviewsPendingCount,
                readyForOperationalReleaseCount: raw.readyForOperationalReleaseCount,
                completionAndPostponementReviews: {
                    totalUniqueCount: raw.completionAndPostponementUniqueCount,
                    completionPendingCount: raw.completionPendingCount,
                    postponementPendingCount: raw.postponementPendingCount,
                },
                delayedAndExceptionalProjects: {
                    totalUniqueCount:
                        totalExceptionIssuesCount + raw.walletDiscrepancyItems.length,
                    delayedCount: raw.delayedCount,
                    missingScheduleCount: raw.missingScheduleCount,
                    missingOperationalReleaseCount: raw.missingOperationalReleaseCount,
                    missingCompletionReleaseCount: raw.missingCompletionReleaseCount,
                    walletReconciliationDiscrepancyCount: raw.walletDiscrepancyItems.length,
                },
            },
            secondaryCounts: {
                pendingProviderApplicationsCount: raw.pendingProviderApplicationsCount,
                resolvedProjectsCount: raw.resolvedProjectsCount,
            },
            recentReportedIssues,
            closedProposalWindows: {
                awaitingSelection: closedAwaitingSelection,
                noProposals: closedNoProposals,
            },
            readyForOperationalRelease,
            executionOversight: {
                statusCounts: raw.executionStatusCounts,
                postponementRequests,
            },
            completionReviews,
            ngoOwnFundedExecution: {
                totalPlannedCount: raw.ngoOwnFundedPlannedCount,
                items: ngoOwnFundedItems,
                lifecycleNote:
                    "NGO own-funded projects bypass community operational-support releases and do not use the community 20/80 wallet split.",
            },
            exceptions: exceptions.slice(0, 10),
            recentActivity,
        };
    }
}
