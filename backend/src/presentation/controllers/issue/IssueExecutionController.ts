import type { Request, Response, NextFunction } from "express";
import { Types } from "mongoose";
import { HttpStatusCode } from "../../../shared/enums/HttpStatusCode.ts";
import { sendSuccess, sendError } from "../../../shared/utils/ApiResponse.ts";
import { sendPaginated } from "../../../shared/response/index.ts";
import { IssueRepository } from "../../../infrastructure/repositories/IssueRepository.ts";
import { ProposalRepository } from "../../../infrastructure/repositories/ProposalRepository.ts";
import { ProviderWalletRepository } from "../../../infrastructure/repositories/ProviderWalletRepository.ts";
import { NotificationRepository } from "../../../infrastructure/repositories/NotificationRepository.ts";
import { PlatformReleaseSettingsRepository } from "../../../infrastructure/repositories/PlatformReleaseSettingsRepository.ts";
import { UserRepository } from "../../../infrastructure/repositories/UserRepository.ts";
import { SubmitIssuePermissionUseCase } from "../../../application/use-cases/issue/SubmitIssuePermissionUseCase.ts";
import { ReviewIssuePermissionUseCase } from "../../../application/use-cases/issue/ReviewIssuePermissionUseCase.ts";
import { ReleaseOperationalSupportUseCase } from "../../../application/use-cases/issue/ReleaseOperationalSupportUseCase.ts";
import { SubmitExpectedStartDateUseCase } from "../../../application/use-cases/issue/SubmitExpectedStartDateUseCase.ts";
import { RequestWorkPostponementUseCase } from "../../../application/use-cases/issue/RequestWorkPostponementUseCase.ts";
import { ReviewWorkPostponementUseCase } from "../../../application/use-cases/issue/ReviewWorkPostponementUseCase.ts";
import { RescheduleWorkUseCase } from "../../../application/use-cases/issue/RescheduleWorkUseCase.ts";
import { StartWorkExecutionUseCase } from "../../../application/use-cases/issue/StartWorkExecutionUseCase.ts";
import { SubmitCompletionProofUseCase } from "../../../application/use-cases/issue/SubmitCompletionProofUseCase.ts";
import { ReviewIssueCompletionUseCase } from "../../../application/use-cases/issue/ReviewIssueCompletionUseCase.ts";
import { GetProviderGoalReachedUseCase } from "../../../application/use-cases/provider/GetProviderGoalReachedUseCase.ts";
import { GetProviderAssignedWorkUseCase } from "../../../application/use-cases/provider/GetProviderAssignedWorkUseCase.ts";
import { GetAdminFundReleasesUseCase } from "../../../application/use-cases/admin/GetAdminFundReleasesUseCase.ts";
import { GetAdminProviderReleasesSummaryUseCase } from "../../../application/use-cases/admin/GetAdminProviderReleasesSummaryUseCase.ts";
import { GetAdminAwaitingCompletionUseCase } from "../../../application/use-cases/admin/GetAdminAwaitingCompletionUseCase.ts";
import { GetAdminReleaseHistoryUseCase } from "../../../application/use-cases/admin/GetAdminReleaseHistoryUseCase.ts";
import { IssueModel } from "../../../infrastructure/models/IssueModel.ts";
import { ProposalModel } from "../../../infrastructure/models/ProposalModel.ts";
import { S3StorageService } from "../../../infrastructure/storage/S3StorageService.ts";
import { FundReleaseConfigurationRepository } from "../../../infrastructure/repositories/FundReleaseConfigurationRepository.ts";
import { parseKolkataDateBoundary } from "../../../shared/utils/financialReporting.ts";
import type { WalletTransactionStatus, WalletTransactionType } from "../../../domain/entities/ProviderWallet.ts";
import { IssueStatus } from "../../../domain/enums/IssueStatus.ts";
import { ProposalStatus } from "../../../domain/enums/ProposalStatus.ts";

const issueRepo = new IssueRepository();
const proposalRepo = new ProposalRepository();
const walletRepo = new ProviderWalletRepository();
const notificationRepo = new NotificationRepository();
const releaseSettingsRepo = new PlatformReleaseSettingsRepository();
const storageService = new S3StorageService();
const fundReleaseConfigRepo = new FundReleaseConfigurationRepository();
const userRepo = new UserRepository();

export class IssueExecutionController {
    async submitPermission(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const userId = req.user?.userId;
            if (!userId) {
                sendError(res, "Unauthorized", HttpStatusCode.UNAUTHORIZED);
                return;
            }
            const issueId = req.params.issueId as string;
            const { authorityName, referenceNumber, issueDate, document } = req.body;

            if (!authorityName || typeof authorityName !== "string" || !authorityName.trim()) {
                sendError(res, "Authority name is required.", HttpStatusCode.BAD_REQUEST);
                return;
            }
            if (!document || !document.url || !document.key) {
                sendError(res, "Permission document file is required.", HttpStatusCode.BAD_REQUEST);
                return;
            }

            const useCase = new SubmitIssuePermissionUseCase(issueRepo, proposalRepo, notificationRepo);
            const result = await useCase.execute({
                issueId,
                providerUserId: userId,
                authorityName,
                referenceNumber,
                issueDate: issueDate ? new Date(issueDate) : undefined,
                document,
            });

            sendSuccess(res, result, "Permission document submitted for admin review.");
        } catch (err) {
            next(err);
        }
    }

    async reviewPermission(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const adminId = req.user?.userId;
            if (!adminId) {
                sendError(res, "Unauthorized", HttpStatusCode.UNAUTHORIZED);
                return;
            }
            const issueId = req.params.issueId as string;
            const { decision, rejectionReason } = req.body;

            if (decision !== "APPROVE" && decision !== "REJECT") {
                sendError(res, "Decision must be APPROVE or REJECT.", HttpStatusCode.BAD_REQUEST);
                return;
            }

            const useCase = new ReviewIssuePermissionUseCase(issueRepo, proposalRepo, notificationRepo);
            const result = await useCase.execute({
                issueId,
                adminUserId: adminId,
                decision,
                rejectionReason,
            });

            sendSuccess(
                res,
                result,
                decision === "APPROVE"
                    ? "Authority permission approved."
                    : "Authority permission rejected."
            );
        } catch (err) {
            next(err);
        }
    }

    async releaseOperationalSupport(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const adminId = req.user?.userId;
            if (!adminId) {
                sendError(res, "Unauthorized", HttpStatusCode.UNAUTHORIZED);
                return;
            }
            const issueId = req.params.issueId as string;
            const useCase = new ReleaseOperationalSupportUseCase(
                issueRepo,
                proposalRepo,
                walletRepo,
                notificationRepo,
                userRepo
            );
            const result = await useCase.execute(issueId, adminId);

            sendSuccess(res, result, "Operational support released to provider's internal JanFix wallet.");
        } catch (err) {
            next(err);
        }
    }

    async submitExpectedStartDate(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const userId = req.user?.userId;
            if (!userId) {
                sendError(res, "Unauthorized", HttpStatusCode.UNAUTHORIZED);
                return;
            }
            const issueId = req.params.issueId as string;
            const { expectedStartDate } = req.body;
            if (!expectedStartDate) {
                sendError(res, "Expected start date is required.", HttpStatusCode.BAD_REQUEST);
                return;
            }

            const useCase = new SubmitExpectedStartDateUseCase(
                issueRepo,
                proposalRepo,
                notificationRepo,
                userRepo
            );
            const result = await useCase.execute(issueId, userId, expectedStartDate);

            sendSuccess(res, result, "Expected work-start date saved successfully.", HttpStatusCode.OK, {
                issue: result,
            });
        } catch (err) {
            next(err);
        }
    }

    async requestPostponement(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const userId = req.user?.userId;
            if (!userId) {
                sendError(res, "Unauthorized", HttpStatusCode.UNAUTHORIZED);
                return;
            }
            const issueId = req.params.issueId as string;
            const { reason, proofDocument, referencedScheduledStartAt } = req.body;

            const useCase = new RequestWorkPostponementUseCase(
                issueRepo,
                proposalRepo,
                notificationRepo,
                userRepo
            );
            const result = await useCase.execute({
                issueId,
                providerUserId: userId,
                reason,
                proofDocument,
                referencedScheduledStartAt,
            });

            sendSuccess(res, result, "Work postponement request submitted for admin review.");
        } catch (err) {
            next(err);
        }
    }

    async reviewPostponement(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const adminId = req.user?.userId;
            if (!adminId) {
                sendError(res, "Unauthorized", HttpStatusCode.UNAUTHORIZED);
                return;
            }
            const issueId = req.params.issueId as string;
            const { decision, decisionMessage } = req.body;

            const useCase = new ReviewWorkPostponementUseCase(
                issueRepo,
                proposalRepo,
                notificationRepo,
                userRepo
            );
            const result = await useCase.execute({
                issueId,
                adminUserId: adminId,
                decision,
                decisionMessage,
            });

            sendSuccess(
                res,
                result,
                decision === "APPROVE"
                    ? "Postponement request approved. Provider may now submit a replacement schedule."
                    : "Postponement request rejected. Existing schedule preserved."
            );
        } catch (err) {
            next(err);
        }
    }

    async rescheduleWork(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const userId = req.user?.userId;
            if (!userId) {
                sendError(res, "Unauthorized", HttpStatusCode.UNAUTHORIZED);
                return;
            }
            const issueId = req.params.issueId as string;
            const { scheduledDate, executionRoadmap } = req.body;

            const useCase = new RescheduleWorkUseCase(
                issueRepo,
                proposalRepo,
                notificationRepo,
                userRepo
            );
            const result = await useCase.execute({
                issueId,
                providerUserId: userId,
                scheduledDate,
                executionRoadmap,
            });

            sendSuccess(res, result, "Replacement work schedule confirmed.");
        } catch (err) {
            next(err);
        }
    }

    async startWork(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const userId = req.user?.userId;
            if (!userId) {
                sendError(res, "Unauthorized", HttpStatusCode.UNAUTHORIZED);
                return;
            }
            const issueId = req.params.issueId as string;

            const useCase = new StartWorkExecutionUseCase(
                issueRepo,
                proposalRepo,
                notificationRepo,
                userRepo
            );
            const result = await useCase.execute({
                issueId,
                providerUserId: userId,
            });

            sendSuccess(res, result, "Work marked as started (ONGOING).");
        } catch (err) {
            next(err);
        }
    }

    async submitCompletionProof(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const userId = req.user?.userId;
            if (!userId) {
                sendError(res, "Unauthorized", HttpStatusCode.UNAUTHORIZED);
                return;
            }
            const issueId = req.params.issueId as string;
            const { proofs, description } = req.body;

            const useCase = new SubmitCompletionProofUseCase(
                issueRepo,
                proposalRepo,
                notificationRepo,
                userRepo
            );
            const result = await useCase.execute(issueId, userId, proofs, { description });

            sendSuccess(res, result, "Completion proof submitted for admin verification.");
        } catch (err) {
            next(err);
        }
    }

    async reviewCompletion(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const adminId = req.user?.userId;
            if (!adminId) {
                sendError(res, "Unauthorized", HttpStatusCode.UNAUTHORIZED);
                return;
            }
            const issueId = req.params.issueId as string;
            const { decision, rejectionReason } = req.body;

            if (decision !== "APPROVE" && decision !== "REJECT") {
                sendError(res, "Decision must be APPROVE or REJECT.", HttpStatusCode.BAD_REQUEST);
                return;
            }

            const useCase = new ReviewIssueCompletionUseCase(
                issueRepo,
                proposalRepo,
                walletRepo,
                notificationRepo,
                userRepo
            );
            const result = await useCase.execute({
                issueId,
                adminUserId: adminId,
                decision,
                rejectionReason,
            });

            sendSuccess(
                res,
                result,
                decision === "APPROVE"
                    ? "Completion approved and issue marked RESOLVED."
                    : "Completion proof rejected."
            );
        } catch (err) {
            next(err);
        }
    }

    async getAssignedWork(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const userId = req.user?.userId;
            if (!userId) {
                sendError(res, "Unauthorized", HttpStatusCode.UNAUTHORIZED);
                return;
            }
            const page = Math.max(1, parseInt(String(req.query.page || "1"), 10) || 1);
            const limit = Math.min(50, Math.max(1, parseInt(String(req.query.limit || "10"), 10) || 10));
            const executionStatus =
                typeof req.query.executionStatus === "string" ? req.query.executionStatus : undefined;
            const search = typeof req.query.search === "string" ? req.query.search.trim() : undefined;

            const useCase = new GetProviderAssignedWorkUseCase(storageService);
            const result = await useCase.execute(userId, page, limit, {
                executionStatus,
                search,
            });

            sendSuccess(res, result, "Assigned work fetched.");
        } catch (err) {
            next(err);
        }
    }

    async getWallet(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const userId = req.user?.userId;
            if (!userId) {
                sendError(res, "Unauthorized", HttpStatusCode.UNAUTHORIZED);
                return;
            }
            const page = Math.max(1, parseInt(String(req.query.page || "1"), 10) || 1);
            const limit = Math.min(50, Math.max(1, parseInt(String(req.query.limit || req.query.pageSize || "15"), 10) || 15));

            const rawType = typeof req.query.type === "string" ? req.query.type.toUpperCase() : undefined;
            const typeFilter: WalletTransactionType | "ALL" | undefined =
                rawType === "OPERATIONAL_SUPPORT" || rawType === "COMPLETION_RELEASE" || rawType === "ALL"
                    ? rawType
                    : undefined;

            const rawStatus = typeof req.query.status === "string" ? req.query.status.toUpperCase() : undefined;
            const statusFilter: WalletTransactionStatus | "ALL" | undefined =
                rawStatus === "COMPLETED" || rawStatus === "ALL" ? rawStatus : undefined;

            const startDateStr = typeof req.query.startDate === "string" && req.query.startDate.trim() ? req.query.startDate.trim() : undefined;
            const endDateStr = typeof req.query.endDate === "string" && req.query.endDate.trim() ? req.query.endDate.trim() : undefined;

            const startDate = startDateStr ? parseKolkataDateBoundary(startDateStr, "start", "startDate") : undefined;
            const endDate = endDateStr ? parseKolkataDateBoundary(endDateStr, "end", "endDate") : undefined;
            if (startDate && endDate && startDate.getTime() > endDate.getTime()) {
                sendError(res, "Start date cannot be after end date.", HttpStatusCode.BAD_REQUEST);
                return;
            }

            const search = typeof req.query.search === "string" ? req.query.search.trim() : undefined;

            const [wallet, txResult] = await Promise.all([
                walletRepo.getOrCreateWallet(userId),
                walletRepo.getTransactionsByProvider(userId, page, limit, {
                    type: typeFilter,
                    status: statusFilter,
                    startDate,
                    endDate,
                    search,
                }),
            ]);

            sendSuccess(res, {
                wallet,
                transactions: txResult.transactions,
                total: txResult.total,
                page,
                limit,
                totalPages: Math.ceil(txResult.total / limit),
            }, "Provider internal wallet fetched.");
        } catch (err) {
            next(err);
        }
    }

    async getReleaseSettings(_req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const overview = await fundReleaseConfigRepo.getOverview();
            sendSuccess(res, overview, "Release split configuration fetched.");
        } catch (err) {
            next(err);
        }
    }

    async updateReleaseSettings(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const adminId = req.user?.userId;
            if (!adminId) {
                sendError(res, "Unauthorized", HttpStatusCode.UNAUTHORIZED);
                return;
            }
            const { operationalSupportPercent, finalReleasePercent, effectiveFrom, effectiveTo } = req.body;
            const created = await fundReleaseConfigRepo.createVersion({
                operationalSupportPercent: Number(operationalSupportPercent),
                finalReleasePercent: Number(finalReleasePercent),
                effectiveFrom: String(effectiveFrom || ""),
                effectiveTo: String(effectiveTo || ""),
                createdBy: adminId,
            });
            sendSuccess(res, created, "Fund release configuration saved.", HttpStatusCode.CREATED);
        } catch (err) {
            next(err);
        }
    }

    async getNocIssues(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const userId = req.user?.userId;
            if (!userId) {
                sendError(res, "Unauthorized", HttpStatusCode.UNAUTHORIZED);
                return;
            }

            const page = Math.max(1, parseInt(String(req.query.page || "1"), 10) || 1);
            const limit = Math.min(50, Math.max(1, parseInt(String(req.query.limit || "10"), 10) || 10));
            const skip = (page - 1) * limit;

            const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
            const visibility = typeof req.query.visibility === "string" ? req.query.visibility : "";
            const nocStatus = typeof req.query.nocStatus === "string" ? req.query.nocStatus : "";
            const isCommunityIssueParam = req.query.isCommunityIssue;

            const selectedProposals = await ProposalModel.find({
                providerId: new Types.ObjectId(userId),
                status: ProposalStatus.SELECTED,
            })
                .select("issueId")
                .lean();

            const issueIds = selectedProposals.map((p) => p.issueId);
            if (issueIds.length === 0) {
                sendSuccess(res, {
                    issues: [],
                    totalItems: 0,
                    page,
                    limit,
                    totalPages: 0,
                }, "NOC issues fetched.");
                return;
            }

            const filter: Record<string, unknown> = {
                _id: { $in: issueIds },
            };

            if (visibility === "PUBLIC" || visibility === "PRIVATE") {
                filter.visibility = visibility;
            }

            if (isCommunityIssueParam === "true") {
                filter.isCommunityIssue = true;
            } else if (isCommunityIssueParam === "false") {
                filter.isCommunityIssue = { $ne: true };
            }

            if (nocStatus === "SUBMITTED") {
                filter["permissionReview.document.url"] = { $exists: true, $ne: "" };
            } else if (nocStatus === "NOT_SUBMITTED") {
                filter.$or = [
                    { permissionReview: { $exists: false } },
                    { "permissionReview.document.url": { $exists: false } },
                    { "permissionReview.document.url": "" },
                ];
            }

            if (search) {
                const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
                const regex = new RegExp(escaped, "i");
                const searchCondition = [{ title: regex }, { description: regex }];
                if (filter.$or) {
                    filter.$and = [{ $or: filter.$or }, { $or: searchCondition }];
                    delete filter.$or;
                } else {
                    filter.$or = searchCondition;
                }
            }

            const [docs, totalItems] = await Promise.all([
                IssueModel.find(filter)
                    .sort({ proposalSelectedAt: -1, updatedAt: -1 })
                    .skip(skip)
                    .limit(limit)
                    .populate("category", "name")
                    .lean(),
                IssueModel.countDocuments(filter),
            ]);

            sendSuccess(res, {
                issues: docs.map((d) => ({
                    id: d._id.toString(),
                    title: d.title,
                    description: d.description,
                    categoryName: (d.category as unknown as { name?: string })?.name,
                    location: d.location,
                    visibility: d.visibility,
                    isCommunityIssue: Boolean(d.isCommunityIssue),
                    status: d.status,
                    proposalSelectedAt: d.proposalSelectedAt,
                    permissionReview: d.permissionReview,
                })),
                totalItems,
                page,
                limit,
                totalPages: Math.ceil(totalItems / limit),
            }, "NOC issues fetched.");
        } catch (err) {
            next(err);
        }
    }

    async getAdminNocManagement(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const page = Math.max(1, parseInt(String(req.query.page || "1"), 10) || 1);
            const limit = Math.min(50, Math.max(1, parseInt(String(req.query.limit || "10"), 10) || 10));
            const skip = (page - 1) * limit;

            const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
            const reviewStatus = typeof req.query.reviewStatus === "string" ? req.query.reviewStatus : "PENDING";
            const visibility = typeof req.query.visibility === "string" ? req.query.visibility : "";
            const isCommunityIssueParam = req.query.isCommunityIssue;

            const filter: Record<string, unknown> = {
                "permissionReview.document.url": { $exists: true, $ne: "" },
            };

            if (reviewStatus === "PENDING" || reviewStatus === "APPROVED" || reviewStatus === "REJECTED") {
                filter["permissionReview.status"] = reviewStatus;
            }
            if (reviewStatus === "PENDING") {
                filter.status = IssueStatus.PERMISSION_PENDING;
            }

            if (visibility === "PUBLIC" || visibility === "PRIVATE") {
                filter.visibility = visibility;
            }

            if (isCommunityIssueParam === "true") {
                filter.isCommunityIssue = true;
            } else if (isCommunityIssueParam === "false") {
                filter.isCommunityIssue = { $ne: true };
            }

            if (search) {
                const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
                const regex = new RegExp(escaped, "i");
                filter.$or = [
                    { title: regex },
                    { "permissionReview.authorityName": regex },
                ];
            }

            const [docs, totalItems] = await Promise.all([
                IssueModel.find(filter)
                    .sort({ "permissionReview.submittedAt": -1, updatedAt: -1 })
                    .skip(skip)
                    .limit(limit)
                    .populate("category", "name")
                    .populate({
                        path: "selectedProposalId",
                        select: "providerId fundingType totalBudgetPaise",
                        populate: {
                            path: "providerId",
                            select: "fullName email providerProfile.providerType providerProfile.organizationName",
                        },
                    })
                    .lean(),
                IssueModel.countDocuments(filter),
            ]);

            const items = await Promise.all(
                docs.map(async (d) => {
                    const proposalPop = d.selectedProposalId as unknown as {
                        _id?: Types.ObjectId;
                        fundingType?: string;
                        totalBudgetPaise?: number;
                        providerId?: {
                            _id?: Types.ObjectId;
                            fullName?: string;
                            email?: string;
                            providerProfile?: {
                                providerType?: string;
                                organizationName?: string;
                            };
                        };
                    } | null;

                    let freshDocUrl = d.permissionReview?.document?.url;
                    if (d.permissionReview?.document?.key) {
                        try {
                            freshDocUrl = await storageService.getPresignedUrl(
                                d.permissionReview.document.key
                            );
                        } catch {
                            // fallback to stored url
                        }
                    }

                    return {
                        id: d._id.toString(),
                        title: d.title,
                        description: d.description,
                        imageUrl: d.images?.[0]?.url,
                        categoryName: (d.category as unknown as { name?: string })?.name,
                        visibility: d.visibility,
                        isCommunityIssue: Boolean(d.isCommunityIssue),
                        status: d.status,
                        fundingType: d.fundingSnapshot?.fundingType ?? proposalPop?.fundingType,
                        provider: proposalPop?.providerId
                            ? {
                                id: proposalPop.providerId._id?.toString(),
                                fullName: proposalPop.providerId.fullName || "Service Provider",
                                providerType: proposalPop.providerId.providerProfile?.providerType,
                                organizationName: proposalPop.providerId.providerProfile?.organizationName,
                            }
                            : null,
                        permissionReview: d.permissionReview
                            ? {
                                ...d.permissionReview,
                                document: {
                                    ...d.permissionReview.document,
                                    url: freshDocUrl,
                                },
                            }
                            : null,
                    };
                })
            );

            sendSuccess(res, {
                items,
                totalItems,
                page,
                limit,
                totalPages: Math.ceil(totalItems / limit),
            }, "Admin NOC management list fetched.");
        } catch (err) {
            next(err);
        }
    }

    async getAdminNocDocumentUrl(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const issueId = req.params.issueId as string;
            if (!Types.ObjectId.isValid(issueId)) {
                sendError(res, "Invalid issue ID.", HttpStatusCode.BAD_REQUEST);
                return;
            }

            const issue = await IssueModel.findById(issueId)
                .select("permissionReview.document")
                .lean();

            if (!issue?.permissionReview?.document?.key) {
                sendError(res, "No permission document found for this issue.", HttpStatusCode.NOT_FOUND);
                return;
            }

            const url = await storageService.getPresignedUrl(issue.permissionReview.document.key);
            sendSuccess(res, { url }, "Fresh signed URL generated.");
        } catch (err) {
            next(err);
        }
    }

    async getProviderGoalReached(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const userId = req.user?.userId;
            if (!userId) {
                sendError(res, "Unauthorized", HttpStatusCode.UNAUTHORIZED);
                return;
            }

            const page = Math.max(1, parseInt(String(req.query.page || "1"), 10) || 1);
            const rawPageSize = req.query.pageSize ?? req.query.limit ?? "10";
            const pageSize = Math.min(50, Math.max(1, parseInt(String(rawPageSize), 10) || 10));
            const search = typeof req.query.search === "string" ? req.query.search.trim() : undefined;

            const useCase = new GetProviderGoalReachedUseCase(issueRepo, storageService);
            const result = await useCase.execute(userId, page, pageSize, { search });

            sendPaginated(
                res,
                result.items,
                result.pagination,
                "issues",
                HttpStatusCode.OK,
                "Goal reached projects fetched."
            );
        } catch (err) {
            next(err);
        }
    }

    async getAdminFundReleases(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const page = Math.max(1, parseInt(String(req.query.page || "1"), 10) || 1);
            const rawPageSize = req.query.pageSize ?? req.query.limit ?? "10";
            const pageSize = Math.min(50, Math.max(1, parseInt(String(rawPageSize), 10) || 10));
            const search = typeof req.query.search === "string" ? req.query.search.trim() : undefined;

            const useCase = new GetAdminFundReleasesUseCase(issueRepo, storageService);
            const result = await useCase.execute(page, pageSize, { search });

            sendPaginated(
                res,
                result.items,
                result.pagination,
                "issues",
                HttpStatusCode.OK,
                "Fund releases queue fetched."
            );
        } catch (err) {
            next(err);
        }
    }

    async getProviderReleasesSummary(_req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const useCase = new GetAdminProviderReleasesSummaryUseCase(issueRepo, walletRepo);
            const summary = await useCase.execute();
            sendSuccess(res, summary, "Provider releases summary fetched.");
        } catch (err) {
            next(err);
        }
    }

    async getProviderReleasesAwaitingCompletion(
        req: Request,
        res: Response,
        next: NextFunction
    ): Promise<void> {
        try {
            const page = Math.max(1, parseInt(String(req.query.page || "1"), 10) || 1);
            const rawPageSize = req.query.pageSize ?? req.query.limit ?? "10";
            const pageSize = Math.min(50, Math.max(1, parseInt(String(rawPageSize), 10) || 10));
            const search = typeof req.query.search === "string" ? req.query.search.trim() : undefined;
            const rawCompletionStatus =
                typeof req.query.completionStatus === "string" ? req.query.completionStatus : undefined;
            const completionStatus =
                rawCompletionStatus === "PENDING" ||
                rawCompletionStatus === "REJECTED" ||
                rawCompletionStatus === "NOT_SUBMITTED" ||
                rawCompletionStatus === "ALL"
                    ? rawCompletionStatus
                    : undefined;

            const rawExecutionStatus =
                typeof req.query.executionStatus === "string" ? req.query.executionStatus : undefined;
            const executionStatus =
                rawExecutionStatus === "UPCOMING" ||
                rawExecutionStatus === "POSTPONEMENT_REQUESTED" ||
                rawExecutionStatus === "POSTPONED" ||
                rawExecutionStatus === "RESCHEDULED" ||
                rawExecutionStatus === "ONGOING" ||
                rawExecutionStatus === "DELAYED" ||
                rawExecutionStatus === "MISSING_SCHEDULE" ||
                rawExecutionStatus === "ALL"
                    ? rawExecutionStatus
                    : undefined;

            const useCase = new GetAdminAwaitingCompletionUseCase(issueRepo, storageService);
            const result = await useCase.execute(page, pageSize, {
                search,
                completionStatus,
                executionStatus,
            });

            sendPaginated(
                res,
                result.items,
                result.pagination,
                "issues",
                HttpStatusCode.OK,
                "Awaiting completion projects fetched."
            );
        } catch (err) {
            next(err);
        }
    }

    async getProviderReleasesHistory(
        req: Request,
        res: Response,
        next: NextFunction
    ): Promise<void> {
        try {
            const page = Math.max(1, parseInt(String(req.query.page || "1"), 10) || 1);
            const rawPageSize = req.query.pageSize ?? req.query.limit ?? "10";
            const pageSize = Math.min(50, Math.max(1, parseInt(String(rawPageSize), 10) || 10));
            const search = typeof req.query.search === "string" ? req.query.search.trim() : undefined;

            const rawType = typeof req.query.type === "string" ? req.query.type : undefined;
            const type =
                rawType === "OPERATIONAL_SUPPORT" ||
                rawType === "COMPLETION_RELEASE" ||
                rawType === "ALL"
                    ? rawType
                    : undefined;

            const rawStatus = typeof req.query.status === "string" ? req.query.status : undefined;
            const status = rawStatus === "COMPLETED" || rawStatus === "ALL" ? rawStatus : undefined;

            let startDate: Date | undefined;
            if (typeof req.query.startDate === "string" && req.query.startDate.trim()) {
                const raw = req.query.startDate.trim();
                const parsed = /^\d{4}-\d{2}-\d{2}$/.test(raw)
                    ? new Date(`${raw}T00:00:00.000Z`)
                    : new Date(raw);
                if (!Number.isNaN(parsed.getTime())) {
                    startDate = parsed;
                }
            }

            let endDate: Date | undefined;
            if (typeof req.query.endDate === "string" && req.query.endDate.trim()) {
                const raw = req.query.endDate.trim();
                const parsed = /^\d{4}-\d{2}-\d{2}$/.test(raw)
                    ? new Date(`${raw}T23:59:59.999Z`)
                    : new Date(raw);
                if (!Number.isNaN(parsed.getTime())) {
                    endDate = parsed;
                }
            }

            const useCase = new GetAdminReleaseHistoryUseCase(walletRepo);
            const result = await useCase.execute(page, pageSize, {
                search,
                type,
                status,
                startDate,
                endDate,
            });

            sendPaginated(
                res,
                result.items,
                result.pagination,
                "transactions",
                HttpStatusCode.OK,
                "Provider release history fetched."
            );
        } catch (err) {
            next(err);
        }
    }
}
