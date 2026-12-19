import { Types, type QueryFilter, type ClientSession, type QueryOptions } from "mongoose";
import type {
    IIssueRepository,
    IssueFilters,
    AdminIssueFilters,
    ReviewEligibleIssueItem,
    ProviderGoalReachedIssueItem,
    AdminFundReleaseIssueItem,
    AdminAwaitingCompletionFilters,
    AdminDashboardRawSummary,
    AdminDashboardRawReportedItem,
    AdminDashboardRawReleaseExceptionItem,
    AdminDashboardRawWalletDiscrepancyItem,
} from "../../domain/interface/IIssueRepository.ts";
import type { Issue } from "../../domain/entities/Issue.ts";
import type { Proposal } from "../../domain/entities/Proposal.ts";
import type { User } from "../../domain/entities/User.ts";
import { IssueModel, type IssueDocument } from "../models/IssueModel.ts";
import { IssueVoteModel } from "../models/IssueVoteModel.ts";
import { IssueCommentModel } from "../models/IssueCommentModel.ts";
import { PrivateIssueMemberModel } from "../models/PrivateIssueMemberModel.ts";
import { ProposalModel } from "../models/ProposalModel.ts";
import { UserModel } from "../models/UserModel.ts";
import { ProviderWalletModel } from "../models/ProviderWalletModel.ts";
import { ProviderWalletTransactionModel } from "../models/ProviderWalletTransactionModel.ts";
import { NotificationModel } from "../models/NotificationModel.ts";
import { BaseRepository } from "./base/BaseRepository.ts";
import { IssueMapper } from "../mappers/IssueMapper.ts";
import { ProposalMapper } from "../mappers/ProposalMapper.ts";
import { UserMapper } from "../mappers/UserMapper.ts";
import type { PaginatedResult } from "../../shared/types/Pagination.ts";
import { IssueStatus } from "../../domain/enums/IssueStatus.ts";
import { ExecutionStatus } from "../../domain/enums/ExecutionStatus.ts";
import { IssueVisibility } from "../../domain/enums/IssueVisibility.ts";
import { ProposalWindowStatus } from "../../domain/enums/ProposalWindowStatus.ts";
import { ProposalFundingType } from "../../domain/enums/ProposalFundingType.ts";
import { ProposalStatus } from "../../domain/enums/ProposalStatus.ts";
import { ApplicationStatus } from "../../domain/enums/ApplicationStatus.ts";
import { Role } from "../../domain/enums/Role.ts";
import type { NotificationType } from "../../domain/enums/NotificationType.ts";
import { getReviewEligibilityThreshold } from "../../shared/utils/issueEligibility.ts";
import { PROPOSAL_SUBMISSION_WINDOW_MS } from "../../shared/constants/proposal.constants.ts";
import {
    computeProjectReleaseState,
    reconcileProviderWallet,
    toSafeIntPaise,
} from "../../shared/utils/financialReporting.ts";

type IssueFilter = QueryFilter<IssueDocument>;

export class IssueRepository extends BaseRepository<Issue> implements IIssueRepository {
    constructor() {
        super(IssueModel, IssueMapper.toEntity);
    }

    async findByUserId(
        userId: string,
        page: number,
        pageSize: number,
        filters?: IssueFilters
    ): Promise<PaginatedResult<Issue>> {
        const safePage = Number.isInteger(page) && page > 0 ? page : 1;
        const safePageSize = Number.isInteger(pageSize) && pageSize > 0 ? Math.min(pageSize, 100) : 10;

        const query: IssueFilter = { createdBy: new Types.ObjectId(userId) };

        if (filters?.status && filters.status !== "ALL") {
            const requestedStatus = filters.status.toString().toUpperCase();
            query.status = requestedStatus as IssueStatus;
        }

        if (filters?.visibility && filters.visibility !== "ALL") {
            const requestedVisibility = filters.visibility.toString().toUpperCase();
            query.visibility = requestedVisibility as IssueVisibility;
        }

        if (filters?.category && filters.category !== "ALL") {
            if (Types.ObjectId.isValid(filters.category)) {
                query.category = new Types.ObjectId(filters.category);
            }
        }

        if (filters?.search && filters.search.trim().length > 0) {
            const escaped = filters.search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            query.$or = [
                { title: { $regex: escaped, $options: "i" } },
                { description: { $regex: escaped, $options: "i" } },
            ];
        }

        if (filters?.isCommunityIssue !== undefined) {
            query.isCommunityIssue = filters.isCommunityIssue;
        }

        const skip = (safePage - 1) * safePageSize;

        const [items, totalItems] = await Promise.all([
            IssueModel.find(query).populate("category").sort({ createdAt: -1, _id: -1 }).skip(skip).limit(safePageSize),
            IssueModel.countDocuments(query),
        ]);

        return {
            items: items.map(IssueMapper.toEntity),
            pagination: {
                totalItems,
                page: safePage,
                pageSize: safePageSize,
                totalPages: Math.ceil(totalItems / safePageSize) || 1,
            },
        };
    }

    override async findById(id: string): Promise<Issue | null> {
        if (!Types.ObjectId.isValid(id)) {
            return null;
        }
        const document = await IssueModel.findById(id)
            .populate("category")
            .populate("createdBy", "fullName");
        if (!document) {
            return null;
        }
        return IssueMapper.toEntity(document);
    }

    async findFeedIssues(
        page: number,
        pageSize: number,
        filters?: IssueFilters,
        requestingUserId?: string
    ): Promise<PaginatedResult<Issue>> {
        const safePage = Number.isInteger(page) && page > 0 ? page : 1;
        const safePageSize = Number.isInteger(pageSize) && pageSize > 0 ? Math.min(pageSize, 100) : 10;

        const validRequestingUserId =
            requestingUserId && Types.ObjectId.isValid(requestingUserId)
                ? new Types.ObjectId(requestingUserId)
                : null;

        // Base Access Conditions according to JanFix business rules:
        // 1. PUBLIC issues are visible across non-rejected statuses (rejected issues are excluded from general feed)
        // 2. Pre-approval PRIVATE issues (non-verified, non-rejected) are visible in general listings
        // 3. Approved/Selected PRIVATE issues (status !== REPORTED and !== REJECTED) are visible ONLY to original reporter
        //    (and explicitly added members once membership support is introduced)
        // 4. Rejected issues (PUBLIC or PRIVATE) must NOT appear in general user-facing issue listings
        const postApprovalPrivateStatuses = [
            IssueStatus.VERIFIED,
            IssueStatus.PERMISSION_PENDING,
            IssueStatus.FUNDRAISING,
            IssueStatus.GOAL_REACHED,
            IssueStatus.PLANNED,
            IssueStatus.ONGOING,
            IssueStatus.COMPLETED,
            IssueStatus.RESOLVED,
        ];

        const baseAccessConditions: Record<string, unknown>[] = [
            {
                visibility: IssueVisibility.PUBLIC,
                status: { $ne: IssueStatus.REJECTED },
            },
            {
                visibility: IssueVisibility.PRIVATE,
                status: { $nin: [...postApprovalPrivateStatuses, IssueStatus.REJECTED] },
            },
        ];

        if (validRequestingUserId) {
            const memberIssueIds = await PrivateIssueMemberModel.distinct("issueId", {
                userId: validRequestingUserId,
            });

            baseAccessConditions.push({
                visibility: IssueVisibility.PRIVATE,
                status: { $in: postApprovalPrivateStatuses },
                createdBy: validRequestingUserId,
            });

            if (memberIssueIds.length > 0) {
                baseAccessConditions.push({
                    visibility: IssueVisibility.PRIVATE,
                    status: { $in: postApprovalPrivateStatuses },
                    _id: { $in: memberIssueIds },
                });
            }
        }

        const andConditions: Record<string, unknown>[] = [{ $or: baseAccessConditions }];

        const requestedVisibility = filters?.visibility?.toString().toUpperCase();
        const requestedStatus = filters?.status?.toString().toUpperCase();

        // 1. Visibility Filter
        if (requestedVisibility && requestedVisibility !== "ALL") {
            andConditions.push({ visibility: requestedVisibility as IssueVisibility });
        }

        // 2. Status Filter
        if (requestedStatus && requestedStatus !== "ALL") {
            andConditions.push({ status: requestedStatus as IssueStatus });
        }

        // 3. Category Filter
        if (filters?.category && filters.category !== "ALL") {
            if (Types.ObjectId.isValid(filters.category)) {
                andConditions.push({ category: new Types.ObjectId(filters.category) });
            }
        }

        // 4. Search Filter
        if (filters?.search && filters.search.trim().length > 0) {
            const escaped = filters.search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            andConditions.push({
                $or: [
                    { title: { $regex: escaped, $options: "i" } },
                    { description: { $regex: escaped, $options: "i" } },
                ],
            });
        }

        // 5. Community Issue Filter
        if (filters?.isCommunityIssue !== undefined) {
            andConditions.push({ isCommunityIssue: filters.isCommunityIssue });
        }

        const query: IssueFilter = andConditions.length > 0 ? { $and: andConditions } : {};
        const skip = (safePage - 1) * safePageSize;

        const [items, totalItems] = await Promise.all([
            IssueModel.find(query).populate("category").sort({ createdAt: -1, _id: -1 }).skip(skip).limit(safePageSize),
            IssueModel.countDocuments(query),
        ]);

        return {
            items: items.map(IssueMapper.toEntity),
            pagination: {
                totalItems,
                page: safePage,
                pageSize: safePageSize,
                totalPages: Math.ceil(totalItems / safePageSize) || 1,
            },
        };
    }

    async findAllPaginated(
        page: number,
        pageSize: number,
        filters?: IssueFilters
    ): Promise<PaginatedResult<Issue>> {
        const safePage = Number.isInteger(page) && page > 0 ? page : 1;
        const safePageSize = Number.isInteger(pageSize) && pageSize > 0 ? Math.min(pageSize, 100) : 10;

        const query: IssueFilter = {};

        if (filters?.status) {
            query.status = filters.status as IssueStatus;
        }

        if (filters?.visibility) {
            query.visibility = filters.visibility as IssueVisibility;
        }

        if (filters?.category) {
            query.category = new Types.ObjectId(filters.category);
        }

        if (filters?.search) {
            const escaped = filters.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            query.$or = [
                { title: { $regex: escaped, $options: "i" } },
                { description: { $regex: escaped, $options: "i" } },
            ];
        }

        const skip = (safePage - 1) * safePageSize;

        const [items, totalItems] = await Promise.all([
            IssueModel.find(query).populate("category").sort({ createdAt: -1, _id: -1 }).skip(skip).limit(safePageSize),
            IssueModel.countDocuments(query),
        ]);

        return {
            items: items.map(IssueMapper.toEntity),
            pagination: {
                totalItems,
                page: safePage,
                pageSize: safePageSize,
                totalPages: Math.ceil(totalItems / safePageSize) || 1,
            },
        };
    }

    async findReviewEligibleIssues(
        page: number,
        pageSize: number,
        filters?: AdminIssueFilters,
        serverNow: Date = new Date()
    ): Promise<PaginatedResult<ReviewEligibleIssueItem>> {
        const safePage = Number.isInteger(page) && page > 0 ? page : 1;
        const safePageSize = Number.isInteger(pageSize) && pageSize > 0 ? Math.min(pageSize, 100) : 10;

        const threshold = getReviewEligibilityThreshold(serverNow);

        const andConditions: Record<string, unknown>[] = [];

        // Status condition:
        // - When status filter is specified and not "ALL":
        //     - VERIFIED: return all verified issues
        //     - REJECTED: return all rejected issues
        //     - REPORTED: return reported issues that have completed their interaction window
        // - When status filter is omitted or "ALL":
        //     - default review queue returns issues pending admin review (REPORTED, createdAt <= threshold)
        if (filters?.status && filters.status !== "ALL") {
            const requestedStatus = filters.status.toString().toUpperCase();
            if (requestedStatus === IssueStatus.VERIFIED) {
                andConditions.push({ status: IssueStatus.VERIFIED });
            } else if (requestedStatus === IssueStatus.REJECTED) {
                andConditions.push({ status: IssueStatus.REJECTED });
            } else if (requestedStatus === IssueStatus.REPORTED) {
                andConditions.push({
                    status: IssueStatus.REPORTED,
                    createdAt: { $lte: threshold },
                });
            } else if (requestedStatus === "IN_WINDOW") {
                andConditions.push({
                    status: IssueStatus.REPORTED,
                    createdAt: { $gt: threshold },
                });
            } else {
                andConditions.push({ status: { $in: [] } });
            }
        } else {
            andConditions.push({
                status: IssueStatus.REPORTED,
                createdAt: { $lte: threshold },
            });
        }

        // Visibility filter: ALL (no restriction), PUBLIC, or PRIVATE
        if (filters?.visibility && filters.visibility !== "ALL") {
            const requestedVisibility = filters.visibility.toString().toUpperCase();
            if (
                requestedVisibility === IssueVisibility.PUBLIC ||
                requestedVisibility === IssueVisibility.PRIVATE
            ) {
                andConditions.push({ visibility: requestedVisibility as IssueVisibility });
            } else {
                andConditions.push({ visibility: { $in: [] } });
            }
        }

        // Category filter
        if (filters?.category && filters.category !== "ALL") {
            if (Types.ObjectId.isValid(filters.category)) {
                andConditions.push({ category: new Types.ObjectId(filters.category) });
            }
        }

        // Search filter (title & description)
        if (filters?.search && filters.search.trim().length > 0) {
            const escaped = filters.search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            andConditions.push({
                $or: [
                    { title: { $regex: escaped, $options: "i" } },
                    { description: { $regex: escaped, $options: "i" } },
                ],
            });
        }

        const query: IssueFilter = { $and: andConditions };
        const skip = (safePage - 1) * safePageSize;

        // Query issues sorted oldest eligible first ({ createdAt: 1, _id: 1 })
        const [docs, totalItems] = await Promise.all([
            IssueModel.find(query)
                .populate("category", "name")
                .populate("createdBy", "fullName email")
                .sort({ createdAt: 1, _id: 1 })
                .skip(skip)
                .limit(safePageSize),
            IssueModel.countDocuments(query),
        ]);

        const issueIds = docs.map((doc) => doc._id);

        // Efficient batch counts for upvotes and comments avoiding N+1 and avoiding loading docs into memory
        const [voteCounts, commentCounts] = await Promise.all([
            issueIds.length > 0
                ? IssueVoteModel.aggregate([
                    { $match: { issueId: { $in: issueIds } } },
                    { $group: { _id: "$issueId", count: { $sum: 1 } } },
                ])
                : Promise.resolve([]),
            issueIds.length > 0
                ? IssueCommentModel.aggregate([
                    { $match: { issueId: { $in: issueIds } } },
                    { $group: { _id: "$issueId", count: { $sum: 1 } } },
                ])
                : Promise.resolve([]),
        ]);

        const voteCountMap = new Map<string, number>(
            voteCounts.map((v: { _id: Types.ObjectId; count: number }) => [v._id.toString(), v.count])
        );
        const commentCountMap = new Map<string, number>(
            commentCounts.map((c: { _id: Types.ObjectId; count: number }) => [c._id.toString(), c.count])
        );

        const items: ReviewEligibleIssueItem[] = docs.map((doc) => {
            const id = doc._id.toString();
            const populatedCategory = doc.category as unknown as { _id?: Types.ObjectId; name?: string } | undefined;
            const populatedUser = doc.createdBy as unknown as { _id?: Types.ObjectId; fullName?: string; email?: string } | undefined;

            return {
                issue: IssueMapper.toEntity(doc),
                reporter: {
                    id: populatedUser?._id ? populatedUser._id.toString() : doc.createdBy?.toString() || "",
                    fullName: populatedUser?.fullName || "Anonymous Reporter",
                    email: populatedUser?.email,
                },
                category: {
                    id: populatedCategory?._id ? populatedCategory._id.toString() : doc.category?.toString() || "",
                    name: populatedCategory?.name || "Unknown Category",
                },
                upvoteCount: voteCountMap.get(id) || 0,
                commentCount: commentCountMap.get(id) || 0,
            };
        });

        return {
            items,
            pagination: {
                totalItems,
                page: safePage,
                pageSize: safePageSize,
                totalPages: Math.max(1, Math.ceil(totalItems / safePageSize)),
            },
        };
    }

    async findProviderIssues(
        page: number,
        pageSize: number,
        providerCategoryIds: string[],
        filters?: { category?: string | undefined; search?: string | undefined; visibility?: string | undefined },
        serverNow: Date = new Date()
    ): Promise<PaginatedResult<Issue>> {
        const safePage = Number.isInteger(page) && page > 0 ? page : 1;
        const safePageSize = Number.isInteger(pageSize) && pageSize > 0 ? Math.min(pageSize, 100) : 10;

        const validCategoryIds = providerCategoryIds
            .filter((id) => Types.ObjectId.isValid(id))
            .map((id) => new Types.ObjectId(id));

        if (validCategoryIds.length === 0) {
            return {
                items: [],
                pagination: {
                    page: safePage,
                    pageSize: safePageSize,
                    totalItems: 0,
                    totalPages: 0,
                },
            };
        }

        const fallbackThreshold = new Date(serverNow.getTime() - PROPOSAL_SUBMISSION_WINDOW_MS);

        const andConditions: Record<string, unknown>[] = [
            {
                status: IssueStatus.VERIFIED,
                visibility: {
                    $in: [
                        IssueVisibility.PUBLIC,
                        IssueVisibility.PRIVATE,
                    ],
                },
                category: {
                    $in: validCategoryIds,
                },
            },
            {
                $or: [
                    { selectedProposalId: null },
                    { selectedProposalId: { $exists: false } },
                ],
            },
            {
                proposalWindowStatus: {
                    $nin: [ProposalWindowStatus.CLOSED, ProposalWindowStatus.CANCELLED],
                },
            },
            {
                $or: [
                    { proposalDeadlineAt: { $gt: serverNow } },
                    {
                        $and: [
                            {
                                $or: [
                                    { proposalDeadlineAt: null },
                                    { proposalDeadlineAt: { $exists: false } },
                                ],
                            },
                            { updatedAt: { $gt: fallbackThreshold } },
                        ],
                    },
                ],
            },
        ];

        if (filters?.category && filters.category !== "ALL" && Types.ObjectId.isValid(filters.category)) {
            andConditions.push({ category: new Types.ObjectId(filters.category) });
        }

        if (filters?.search && filters.search.trim().length > 0) {
            const escaped = filters.search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            andConditions.push({
                title: { $regex: escaped, $options: "i" },
            });
        }

        if (filters?.visibility && filters.visibility !== "ALL") {
            const requestedVisibility = filters.visibility.toString().toUpperCase();
            if (
                requestedVisibility === IssueVisibility.PUBLIC ||
                requestedVisibility === IssueVisibility.PRIVATE
            ) {
                andConditions.push({ visibility: requestedVisibility as IssueVisibility });
            } else {
                andConditions.push({ visibility: { $in: [] } });
            }
        }

        const query = { $and: andConditions };
        const totalItems = await IssueModel.countDocuments(query);
        const totalPages = Math.max(1, Math.ceil(totalItems / safePageSize));
        const skip = (safePage - 1) * safePageSize;

        const documents = await IssueModel.find(query)
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(safePageSize)
            .populate("category", "name")
            .populate("createdBy", "fullName");

        return {
            items: documents.map(IssueMapper.toEntity),
            pagination: {
                page: safePage,
                pageSize: safePageSize,
                totalItems,
                totalPages,
            },
        };
    }

    async updateStatusIfEligible(
        id: string,
        newStatus: IssueStatus,
        allowedCurrentStatuses: IssueStatus[],
        rejectionReason?: string,
        serverNow: Date = new Date()
    ): Promise<Issue | null> {
        if (!Types.ObjectId.isValid(id)) return null;

        const updateDoc: Record<string, unknown> = {
            status: newStatus,
        };

        if (newStatus === IssueStatus.REJECTED && rejectionReason !== undefined) {
            updateDoc.rejectionReason = rejectionReason;
        } else if (newStatus === IssueStatus.VERIFIED) {
            updateDoc.$unset = { rejectionReason: 1 };
            updateDoc.proposalOpenedAt = serverNow;
            updateDoc.proposalDeadlineAt = new Date(serverNow.getTime() + PROPOSAL_SUBMISSION_WINDOW_MS);
            updateDoc.proposalWindowStatus = ProposalWindowStatus.OPEN;
        }

        const updated = await IssueModel.findOneAndUpdate(
            {
                _id: new Types.ObjectId(id),
                status: { $in: allowedCurrentStatuses },
                createdAt: { $lte: getReviewEligibilityThreshold(serverNow) },
            },
            updateDoc,
            { returnDocument: "after" }
        ).populate("category");

        return updated ? IssueMapper.toEntity(updated) : null;
    }

    async incrementRaisedAmount(
        issueId: string,
        amountPaise: number,
        session?: ClientSession,
        releaseReservedPaise?: number
    ): Promise<Issue | null> {
        if (!Types.ObjectId.isValid(issueId)) return null;

        const options: QueryOptions = { returnDocument: "after" };
        if (session) {
            options.session = session;
        }

        const incFields: Record<string, number> = {
            "fundingSnapshot.amountRaisedPaise": amountPaise,
        };
        if (releaseReservedPaise && releaseReservedPaise > 0) {
            incFields["fundingSnapshot.reservedAmountPaise"] = -releaseReservedPaise;
        }

        const updated = await IssueModel.findByIdAndUpdate(
            issueId,
            {
                $inc: incFields,
            },
            options
        ).populate("category");

        if (updated && updated.fundingSnapshot && (updated.fundingSnapshot.reservedAmountPaise ?? 0) < 0) {
            await IssueModel.updateOne(
                { _id: issueId, "fundingSnapshot.reservedAmountPaise": { $lt: 0 } },
                { $set: { "fundingSnapshot.reservedAmountPaise": 0 } },
                session ? { session } : undefined
            );
            updated.fundingSnapshot.reservedAmountPaise = 0;
        }

        return updated ? IssueMapper.toEntity(updated) : null;
    }

    async reserveFunding(
        issueId: string,
        deltaPaise: number,
        session?: ClientSession
    ): Promise<Issue | null> {
        if (!Types.ObjectId.isValid(issueId)) return null;

        const options: QueryOptions = { returnDocument: "after" };
        if (session) {
            options.session = session;
        }

        const filter: Record<string, unknown> = {
            _id: issueId,
            status: IssueStatus.FUNDRAISING,
            "fundingSnapshot.fundingType": "COMMUNITY_FUNDING",
        };

        if (deltaPaise > 0) {
            filter.$expr = {
                $lte: [
                    {
                        $add: [
                            { $ifNull: ["$fundingSnapshot.amountRaisedPaise", 0] },
                            { $ifNull: ["$fundingSnapshot.reservedAmountPaise", 0] },
                            deltaPaise,
                        ],
                    },
                    "$fundingSnapshot.fundingTargetPaise",
                ],
            };
        }

        const updated = await IssueModel.findOneAndUpdate(
            filter,
            {
                $inc: { "fundingSnapshot.reservedAmountPaise": deltaPaise },
            },
            options
        ).populate("category");

        if (updated && updated.fundingSnapshot && (updated.fundingSnapshot.reservedAmountPaise ?? 0) < 0) {
            await IssueModel.updateOne(
                { _id: issueId, "fundingSnapshot.reservedAmountPaise": { $lt: 0 } },
                { $set: { "fundingSnapshot.reservedAmountPaise": 0 } },
                session ? { session } : undefined
            );
            updated.fundingSnapshot.reservedAmountPaise = 0;
        }

        return updated ? IssueMapper.toEntity(updated) : null;
    }

    async releaseReservedFunding(
        issueId: string,
        amountPaise: number,
        session?: ClientSession
    ): Promise<Issue | null> {
        if (!Types.ObjectId.isValid(issueId) || amountPaise <= 0) return null;

        const options: QueryOptions = { returnDocument: "after" };
        if (session) {
            options.session = session;
        }

        const updated = await IssueModel.findByIdAndUpdate(
            issueId,
            {
                $inc: { "fundingSnapshot.reservedAmountPaise": -amountPaise },
            },
            options
        ).populate("category");

        if (updated && updated.fundingSnapshot && (updated.fundingSnapshot.reservedAmountPaise ?? 0) < 0) {
            await IssueModel.updateOne(
                { _id: issueId, "fundingSnapshot.reservedAmountPaise": { $lt: 0 } },
                { $set: { "fundingSnapshot.reservedAmountPaise": 0 } },
                session ? { session } : undefined
            );
            updated.fundingSnapshot.reservedAmountPaise = 0;
        }

        return updated ? IssueMapper.toEntity(updated) : null;
    }

    async findProviderGoalReachedIssues(
        providerUserId: string,
        page: number,
        pageSize: number,
        filters?: { search?: string | undefined }
    ): Promise<PaginatedResult<ProviderGoalReachedIssueItem>> {
        const safePage = Number.isInteger(page) && page > 0 ? page : 1;
        const safePageSize = Number.isInteger(pageSize) && pageSize > 0 ? Math.min(pageSize, 50) : 10;

        if (!Types.ObjectId.isValid(providerUserId)) {
            return {
                items: [],
                pagination: { page: safePage, pageSize: safePageSize, totalItems: 0, totalPages: 0 },
            };
        }

        const selectedProposalDocs = await ProposalModel.find({
            providerId: new Types.ObjectId(providerUserId),
            status: ProposalStatus.SELECTED,
        });

        if (selectedProposalDocs.length === 0) {
            return {
                items: [],
                pagination: { page: safePage, pageSize: safePageSize, totalItems: 0, totalPages: 0 },
            };
        }

        const proposalMap = new Map<string, Proposal>();
        const selectedProposalObjectIds: Types.ObjectId[] = [];
        for (const pDoc of selectedProposalDocs) {
            const entity = ProposalMapper.toEntity(pDoc);
            if (entity.id) {
                proposalMap.set(entity.id, entity);
                selectedProposalObjectIds.push(pDoc._id);
            }
        }

        const query: IssueFilter = {
            selectedProposalId: { $in: selectedProposalObjectIds },
            status: IssueStatus.GOAL_REACHED,
            "fundingSnapshot.fundingType": ProposalFundingType.COMMUNITY_FUNDING,
        };

        if (filters?.search && filters.search.trim().length > 0) {
            const escaped = filters.search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            const regex = new RegExp(escaped, "i");
            query.$or = [
                { title: regex },
                { description: regex },
                { "location.city": regex },
                { "location.address": regex },
            ];
        }

        const skip = (safePage - 1) * safePageSize;
        const [docs, totalItems] = await Promise.all([
            IssueModel.find(query)
                .sort({ goalReachedAt: -1, updatedAt: -1 })
                .skip(skip)
                .limit(safePageSize)
                .populate("category", "name"),
            IssueModel.countDocuments(query),
        ]);

        const items: ProviderGoalReachedIssueItem[] = [];
        for (const doc of docs) {
            const issue = IssueMapper.toEntity(doc);
            const selectedProposal = issue.selectedProposalId
                ? proposalMap.get(issue.selectedProposalId)
                : undefined;
            if (selectedProposal) {
                items.push({ issue, selectedProposal });
            }
        }

        return {
            items,
            pagination: {
                page: safePage,
                pageSize: safePageSize,
                totalItems,
                totalPages: totalItems === 0 ? 0 : Math.ceil(totalItems / safePageSize),
            },
        };
    }

    private _buildReadyToReleaseBaseQuery(): IssueFilter {
        return {
            status: IssueStatus.GOAL_REACHED,
            "fundingSnapshot.fundingType": ProposalFundingType.COMMUNITY_FUNDING,
            selectedProposalId: { $exists: true, $ne: null },
            "executionDetails.expectedStartDate": { $exists: true, $ne: null },
            "fundingSnapshot.operationalSupportReleasedAt": { $exists: false },
            "fundingSnapshot.operationalSupportPaise": { $gt: 0 },
        };
    }

    private _buildAwaitingCompletionBaseQuery(): IssueFilter {
        return {
            status: { $in: [IssueStatus.PLANNED, IssueStatus.ONGOING] },
            selectedProposalId: { $exists: true, $ne: null },
            $or: [
                {
                    "fundingSnapshot.fundingType": ProposalFundingType.COMMUNITY_FUNDING,
                    "fundingSnapshot.operationalSupportReleasedAt": { $exists: true, $ne: null },
                    "fundingSnapshot.finalReleaseCreditedAt": { $exists: false },
                },
                {
                    "fundingSnapshot.fundingType": ProposalFundingType.NGO_OWN_FUNDING,
                    $or: [
                        { "executionDetails.activeSchedule.scheduledStartAt": { $type: "date" } },
                        { "executionDetails.actualStartedAt": { $exists: true, $ne: null } },
                        {
                            "executionDetails.executionStatus": {
                                $in: [
                                    ExecutionStatus.POSTPONEMENT_REQUESTED,
                                    ExecutionStatus.POSTPONED,
                                    ExecutionStatus.RESCHEDULED,
                                    ExecutionStatus.ONGOING,
                                    ExecutionStatus.DELAYED,
                                ],
                            },
                        },
                        {
                            "executionDetails.completionStatus": {
                                $in: ["PENDING", "APPROVED", "REJECTED"],
                            },
                        },
                    ],
                },
            ],
        };
    }

    private _buildMissingScheduleBaseQuery(): IssueFilter {
        return {
            status: { $in: [IssueStatus.PLANNED, IssueStatus.ONGOING] },
            "fundingSnapshot.fundingType": ProposalFundingType.COMMUNITY_FUNDING,
            selectedProposalId: { $exists: true, $ne: null },
            "fundingSnapshot.operationalSupportReleasedAt": { $exists: true, $ne: null },
            "fundingSnapshot.finalReleaseCreditedAt": { $exists: false },
            $or: [
                { "executionDetails.activeSchedule.scheduledStartAt": { $exists: false } },
                { "executionDetails.activeSchedule.scheduledStartAt": null },
            ],
        };
    }

    private async _applyAdminReleaseSearchFilter(
        query: IssueFilter,
        search?: string
    ): Promise<void> {
        if (!search || search.trim().length === 0) return;

        const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const regex = new RegExp(escaped, "i");

        const matchingUsers = await UserModel.find({
            $or: [
                { fullName: regex },
                { "providerProfile.identity.providerName": regex },
            ],
        })
            .select("_id")
            .lean();

        const matchingUserIds = matchingUsers.map((u) => u._id);
        let matchingProposalIds: Types.ObjectId[] = [];
        if (matchingUserIds.length > 0) {
            const proposals = await ProposalModel.find({
                providerId: { $in: matchingUserIds },
                status: ProposalStatus.SELECTED,
            })
                .select("_id")
                .lean();
            matchingProposalIds = proposals.map((p) => p._id);
        }

        const orConditions: IssueFilter[] = [
            { title: regex },
            { description: regex },
            { "location.city": regex },
            { "location.address": regex },
        ];

        if (matchingProposalIds.length > 0) {
            orConditions.push({ selectedProposalId: { $in: matchingProposalIds } });
        }

        query.$or = orConditions;
    }

    private async _hydrateAdminReleaseIssues(
        docs: IssueDocument[]
    ): Promise<AdminFundReleaseIssueItem[]> {
        if (docs.length === 0) return [];

        const proposalIds = docs
            .map((d) => d.selectedProposalId)
            .filter((id): id is Types.ObjectId => Boolean(id));

        const proposalDocs = await ProposalModel.find({
            _id: { $in: proposalIds },
            status: ProposalStatus.SELECTED,
        });

        const proposalMap = new Map<string, Proposal>();
        const providerIdSet = new Set<string>();
        for (const pDoc of proposalDocs) {
            const entity = ProposalMapper.toEntity(pDoc);
            if (entity.id) {
                proposalMap.set(entity.id, entity);
                providerIdSet.add(entity.providerId);
            }
        }

        const providerObjectIds = Array.from(providerIdSet)
            .filter((id) => Types.ObjectId.isValid(id))
            .map((id) => new Types.ObjectId(id));

        const providerDocs =
            providerObjectIds.length > 0
                ? await UserModel.find({ _id: { $in: providerObjectIds } }).select(
                    "fullName roles activeMode isVerified authProvider accountStatus providerProfile.identity providerProfile.documents.profileImage providerProfile.documents.logo providerProfile.organizationProfile providerProfile.volunteerGroupProfile providerProfile.status"
                )
                : [];

        const providerMap = new Map<string, User>();
        for (const uDoc of providerDocs) {
            const userEntity = UserMapper.toEntity(uDoc);
            if (userEntity.id) {
                providerMap.set(userEntity.id, userEntity);
            }
        }

        const items: AdminFundReleaseIssueItem[] = [];
        for (const doc of docs) {
            const issue = IssueMapper.toEntity(doc);
            if (!issue.selectedProposalId) continue;
            const selectedProposal = proposalMap.get(issue.selectedProposalId);
            if (!selectedProposal) continue;
            const providerUser = providerMap.get(selectedProposal.providerId) ?? null;
            items.push({ issue, selectedProposal, providerUser });
        }

        return items;
    }

    async findAdminFundReleaseIssues(
        page: number,
        pageSize: number,
        filters?: { search?: string | undefined }
    ): Promise<PaginatedResult<AdminFundReleaseIssueItem>> {
        const safePage = Number.isInteger(page) && page > 0 ? page : 1;
        const safePageSize = Number.isInteger(pageSize) && pageSize > 0 ? Math.min(pageSize, 50) : 10;

        const query = this._buildReadyToReleaseBaseQuery();
        await this._applyAdminReleaseSearchFilter(query, filters?.search);

        const skip = (safePage - 1) * safePageSize;
        const [docs, totalItems] = await Promise.all([
            IssueModel.find(query)
                .sort({ "executionDetails.expectedStartDateSubmittedAt": -1, goalReachedAt: -1, updatedAt: -1 })
                .skip(skip)
                .limit(safePageSize)
                .populate("category", "name"),
            IssueModel.countDocuments(query),
        ]);

        const items = await this._hydrateAdminReleaseIssues(docs);

        return {
            items,
            pagination: {
                page: safePage,
                pageSize: safePageSize,
                totalItems,
                totalPages: totalItems === 0 ? 0 : Math.ceil(totalItems / safePageSize),
            },
        };
    }

    async findAdminAwaitingCompletionIssues(
        page: number,
        pageSize: number,
        filters?: AdminAwaitingCompletionFilters
    ): Promise<PaginatedResult<AdminFundReleaseIssueItem>> {
        const safePage = Number.isInteger(page) && page > 0 ? page : 1;
        const safePageSize = Number.isInteger(pageSize) && pageSize > 0 ? Math.min(pageSize, 50) : 10;

        const query = this._buildAwaitingCompletionBaseQuery();
        const andConditions: IssueFilter[] = [];

        if (filters?.completionStatus && filters.completionStatus !== "ALL") {
            if (filters.completionStatus === "NOT_SUBMITTED") {
                andConditions.push({ "executionDetails.completionStatus": { $exists: false } });
            } else {
                andConditions.push({ "executionDetails.completionStatus": filters.completionStatus });
            }
        }

        if (filters?.executionStatus && filters.executionStatus !== "ALL") {
            if (filters.executionStatus === "MISSING_SCHEDULE") {
                andConditions.push({
                    $or: [
                        { "executionDetails.activeSchedule.scheduledStartAt": { $exists: false } },
                        { "executionDetails.activeSchedule.scheduledStartAt": null },
                    ],
                });
            } else if (filters.executionStatus === ExecutionStatus.UPCOMING) {
                andConditions.push({
                    $or: [
                        { "executionDetails.executionStatus": ExecutionStatus.UPCOMING },
                        {
                            "executionDetails.executionStatus": { $exists: false },
                            "executionDetails.actualStartedAt": { $exists: false },
                            "executionDetails.completionStatus": { $nin: ["PENDING", "APPROVED"] },
                        },
                    ],
                });
            } else if (filters.executionStatus === ExecutionStatus.ONGOING) {
                andConditions.push({
                    $or: [
                        { "executionDetails.executionStatus": ExecutionStatus.ONGOING },
                        {
                            "executionDetails.executionStatus": { $exists: false },
                            $or: [
                                { "executionDetails.actualStartedAt": { $exists: true } },
                                { "executionDetails.completionStatus": { $in: ["PENDING", "APPROVED"] } },
                            ],
                        },
                    ],
                });
            } else {
                andConditions.push({
                    "executionDetails.executionStatus": filters.executionStatus as ExecutionStatus,
                });
            }
        }

        await this._applyAdminReleaseSearchFilter(query, filters?.search);
        if (query.$or) {
            andConditions.push({ $or: query.$or });
            delete query.$or;
        }
        if (andConditions.length > 0) {
            query.$and = andConditions;
        }

        const skip = (safePage - 1) * safePageSize;
        const [docs, totalItems] = await Promise.all([
            IssueModel.find(query)
                .sort({ "fundingSnapshot.operationalSupportReleasedAt": -1, updatedAt: -1 })
                .skip(skip)
                .limit(safePageSize)
                .populate("category", "name"),
            IssueModel.countDocuments(query),
        ]);

        const items = await this._hydrateAdminReleaseIssues(docs);

        return {
            items,
            pagination: {
                page: safePage,
                pageSize: safePageSize,
                totalItems,
                totalPages: totalItems === 0 ? 0 : Math.ceil(totalItems / safePageSize),
            },
        };
    }

    async countReadyToReleaseIssues(): Promise<number> {
        return IssueModel.countDocuments(this._buildReadyToReleaseBaseQuery());
    }

    async countAwaitingCompletionIssues(): Promise<number> {
        return IssueModel.countDocuments(this._buildAwaitingCompletionBaseQuery());
    }

    async countAwaitingCompletionBreakdown(): Promise<{
        pendingPostponementCount: number;
        delayedWorkCount: number;
        missingScheduleCount: number;
    }> {
        const base = this._buildAwaitingCompletionBaseQuery();
        const missingScheduleBase = this._buildMissingScheduleBaseQuery();
        const [pendingPostponementCount, delayedWorkCount, missingScheduleCount] = await Promise.all([
            IssueModel.countDocuments({
                ...base,
                "executionDetails.executionStatus": ExecutionStatus.POSTPONEMENT_REQUESTED,
            }),
            IssueModel.countDocuments({
                ...base,
                "executionDetails.executionStatus": ExecutionStatus.DELAYED,
            }),
            IssueModel.countDocuments(missingScheduleBase),
        ]);
        return { pendingPostponementCount, delayedWorkCount, missingScheduleCount };
    }

    async findProviderSelectedIssuesWithProposal(
        providerUserId: string
    ): Promise<ProviderGoalReachedIssueItem[]> {
        if (!Types.ObjectId.isValid(providerUserId)) {
            return [];
        }

        const selectedProposalDocs = await ProposalModel.find({
            providerId: new Types.ObjectId(providerUserId),
            status: ProposalStatus.SELECTED,
        });

        if (selectedProposalDocs.length === 0) {
            return [];
        }

        const proposalMap = new Map<string, Proposal>();
        const issueIds: Types.ObjectId[] = [];
        for (const pDoc of selectedProposalDocs) {
            const entity = ProposalMapper.toEntity(pDoc);
            if (entity.id) {
                proposalMap.set(entity.id, entity);
            }
            issueIds.push(pDoc.issueId);
        }

        const issueDocs = await IssueModel.find({
            _id: { $in: issueIds },
            status: { $ne: IssueStatus.REJECTED },
        })
            .populate("category", "name")
            .sort({ updatedAt: -1 });

        const items: ProviderGoalReachedIssueItem[] = [];
        for (const doc of issueDocs) {
            const issue = IssueMapper.toEntity(doc);
            const selectedProposal = issue.selectedProposalId
                ? proposalMap.get(issue.selectedProposalId)
                : undefined;
            if (selectedProposal) {
                items.push({ issue, selectedProposal });
            }
        }

        return items;
    }

    async getAdminDashboardRawSummary(
        serverNow: Date = new Date()
    ): Promise<AdminDashboardRawSummary> {
        const threshold = getReviewEligibilityThreshold(serverNow);
        const awaitingBase = this._buildAwaitingCompletionBaseQuery();
        const missingScheduleBase = this._buildMissingScheduleBaseQuery();
        const readyBase = this._buildReadyToReleaseBaseQuery();

        const [
            awaitingVerificationEligibleCount,
            awaitingVerificationInWindowCount,
            eligibleDocs,
            closedWindowFacetResult,
            nocReviewsPendingCount,
            readyForOperationalReleaseCount,
            readyReleaseDocs,
            completionPendingCount,
            postponementPendingCount,
            completionAndPostponementUniqueCount,
            executionBucketAgg,
            postponementDocs,
            awaitingCompletionDocs,
            ngoOwnFundedPlannedCount,
            ngoOwnFundedDocs,
            delayedDocs,
            delayedCount,
            missingScheduleDocs,
            missingScheduleCount,
            communityReleaseCandidates,
            walletDocs,
            walletTxAgg,
            pendingProviderApplicationsCount,
            resolvedProjectsCount,
            recentIssueDocs,
            recentWalletTxs,
            recentApplicationDocs,
            adminUserDocs,
        ] = await Promise.all([
            IssueModel.countDocuments({
                status: IssueStatus.REPORTED,
                createdAt: { $lte: threshold },
            }),
            IssueModel.countDocuments({
                status: IssueStatus.REPORTED,
                createdAt: { $gt: threshold },
            }),
            IssueModel.find({
                status: IssueStatus.REPORTED,
                createdAt: { $lte: threshold },
            })
                .populate("category", "name")
                .populate("createdBy", "fullName email")
                .sort({ createdAt: 1, _id: 1 })
                .limit(8),
            IssueModel.aggregate<{
                awaitingSelectionCount: Array<{ count: number }>;
                zeroProposalExpiredCount: Array<{ count: number }>;
                awaitingSelectionItems: Array<{
                    issueId: string;
                    title: string;
                    categoryName: string;
                    submittedProposalCount: number;
                    proposalDeadlineAt: Date;
                }>;
                noProposalItems: Array<{
                    issueId: string;
                    title: string;
                    categoryName: string;
                    submittedProposalCount: number;
                    proposalDeadlineAt: Date;
                }>;
            }>([
                {
                    $match: {
                        status: IssueStatus.VERIFIED,
                        proposalWindowStatus: { $ne: ProposalWindowStatus.CANCELLED },
                        proposalDeadlineAt: { $type: "date", $lte: serverNow },
                        $or: [
                            { selectedProposalId: null },
                            { selectedProposalId: { $exists: false } },
                        ],
                    },
                },
                {
                    $lookup: {
                        from: "proposals",
                        let: { iid: "$_id" },
                        pipeline: [
                            {
                                $match: {
                                    $expr: {
                                        $and: [
                                            { $eq: ["$issueId", "$$iid"] },
                                            { $eq: ["$status", ProposalStatus.SUBMITTED] },
                                        ],
                                    },
                                },
                            },
                            { $project: { _id: 1 } },
                        ],
                        as: "submittedProposalDocs",
                    },
                },
                {
                    $addFields: {
                        submittedProposalCount: { $size: "$submittedProposalDocs" },
                    },
                },
                {
                    $lookup: {
                        from: "categories",
                        localField: "category",
                        foreignField: "_id",
                        as: "categoryDoc",
                    },
                },
                {
                    $addFields: {
                        resolvedCategoryName: {
                            $ifNull: [
                                { $arrayElemAt: ["$categoryDoc.name", 0] },
                                "General",
                            ],
                        },
                    },
                },
                {
                    $facet: {
                        awaitingSelectionCount: [
                            { $match: { submittedProposalCount: { $gt: 0 } } },
                            { $count: "count" },
                        ],
                        zeroProposalExpiredCount: [
                            { $match: { submittedProposalCount: 0 } },
                            { $count: "count" },
                        ],
                        awaitingSelectionItems: [
                            { $match: { submittedProposalCount: { $gt: 0 } } },
                            { $sort: { proposalDeadlineAt: 1, _id: 1 } },
                            { $limit: 6 },
                            {
                                $project: {
                                    _id: 0,
                                    issueId: { $toString: "$_id" },
                                    title: 1,
                                    categoryName: "$resolvedCategoryName",
                                    submittedProposalCount: 1,
                                    proposalDeadlineAt: 1,
                                },
                            },
                        ],
                        noProposalItems: [
                            { $match: { submittedProposalCount: 0 } },
                            { $sort: { proposalDeadlineAt: 1, _id: 1 } },
                            { $limit: 6 },
                            {
                                $project: {
                                    _id: 0,
                                    issueId: { $toString: "$_id" },
                                    title: 1,
                                    categoryName: "$resolvedCategoryName",
                                    submittedProposalCount: 1,
                                    proposalDeadlineAt: 1,
                                },
                            },
                        ],
                    },
                },
            ]),
            IssueModel.countDocuments({
                status: IssueStatus.PERMISSION_PENDING,
                "permissionReview.status": "PENDING",
                "permissionReview.document.url": { $exists: true, $type: "string", $ne: "" },
            }),
            IssueModel.countDocuments(readyBase),
            IssueModel.find(readyBase)
                .sort({ "executionDetails.expectedStartDateSubmittedAt": -1, goalReachedAt: -1, updatedAt: -1 })
                .limit(5)
                .populate("category", "name"),
            IssueModel.countDocuments({
                status: { $in: [IssueStatus.PLANNED, IssueStatus.ONGOING] },
                "executionDetails.completionStatus": "PENDING",
                selectedProposalId: { $exists: true, $ne: null },
            }),
            IssueModel.countDocuments({
                ...awaitingBase,
                "executionDetails.executionStatus": ExecutionStatus.POSTPONEMENT_REQUESTED,
            }),
            IssueModel.countDocuments({
                status: { $in: [IssueStatus.PLANNED, IssueStatus.ONGOING] },
                $or: [
                    {
                        "executionDetails.completionStatus": "PENDING",
                        selectedProposalId: { $exists: true, $ne: null },
                    },
                    {
                        ...awaitingBase,
                        "executionDetails.executionStatus": ExecutionStatus.POSTPONEMENT_REQUESTED,
                    },
                ],
            }),
            IssueModel.aggregate<{ _id: string; count: number }>([
                { $match: awaitingBase },
                {
                    $addFields: {
                        effectiveExecStatus: {
                            $cond: [
                                { $ifNull: ["$executionDetails.executionStatus", false] },
                                "$executionDetails.executionStatus",
                                {
                                    $cond: [
                                        {
                                            $or: [
                                                { $ifNull: ["$executionDetails.actualStartedAt", false] },
                                                { $in: ["$executionDetails.completionStatus", ["PENDING", "APPROVED"]] },
                                            ],
                                        },
                                        ExecutionStatus.ONGOING,
                                        ExecutionStatus.UPCOMING,
                                    ],
                                },
                            ],
                        },
                    },
                },
                { $group: { _id: "$effectiveExecStatus", count: { $sum: 1 } } },
            ]),
            IssueModel.find({
                ...awaitingBase,
                "executionDetails.executionStatus": ExecutionStatus.POSTPONEMENT_REQUESTED,
            })
                .sort({ "executionDetails.activePostponementRequest.requestedAt": 1, updatedAt: 1 })
                .limit(5)
                .populate("category", "name"),
            IssueModel.find({
                status: { $in: [IssueStatus.PLANNED, IssueStatus.ONGOING] },
                "executionDetails.completionStatus": "PENDING",
                selectedProposalId: { $exists: true, $ne: null },
            })
                .sort({ "executionDetails.completionSubmittedAt": 1, updatedAt: 1 })
                .limit(5)
                .populate("category", "name"),
            IssueModel.countDocuments({
                status: IssueStatus.PLANNED,
                "fundingSnapshot.fundingType": ProposalFundingType.NGO_OWN_FUNDING,
            }),
            IssueModel.find({
                status: IssueStatus.PLANNED,
                "fundingSnapshot.fundingType": ProposalFundingType.NGO_OWN_FUNDING,
            })
                .sort({ permissionApprovedAt: -1, updatedAt: -1 })
                .limit(5)
                .populate("category", "name"),
            IssueModel.find({
                ...awaitingBase,
                "executionDetails.executionStatus": ExecutionStatus.DELAYED,
            })
                .sort({ "executionDetails.delayedDetectedAt": 1, updatedAt: -1 })
                .limit(10)
                .populate("category", "name"),
            IssueModel.countDocuments({
                ...awaitingBase,
                "executionDetails.executionStatus": ExecutionStatus.DELAYED,
            }),
            IssueModel.find(missingScheduleBase)
                .sort({ "fundingSnapshot.operationalSupportReleasedAt": -1, updatedAt: -1 })
                .limit(10)
                .populate("category", "name"),
            IssueModel.countDocuments(missingScheduleBase),
            IssueModel.find({
                "fundingSnapshot.fundingType": ProposalFundingType.COMMUNITY_FUNDING,
                status: {
                    $in: [
                        IssueStatus.PLANNED,
                        IssueStatus.ONGOING,
                        IssueStatus.COMPLETED,
                        IssueStatus.RESOLVED,
                    ],
                },
            })
                .select("title status fundingSnapshot executionDetails.executionStatus executionDetails.completionStatus")
                .lean(),
            ProviderWalletModel.find({})
                .select("providerUserId balancePaise totalCreditedPaise")
                .populate("providerUserId", "fullName providerProfile.identity.providerName")
                .lean(),
            ProviderWalletTransactionModel.aggregate<{
                _id: Types.ObjectId;
                credits: number;
            }>([
                { $match: { status: "COMPLETED", direction: "CREDIT" } },
                { $group: { _id: "$providerUserId", credits: { $sum: "$amountPaise" } } },
            ]),
            UserModel.countDocuments({
                "providerProfile.status.applicationStatus": ApplicationStatus.UNDER_REVIEW,
            }),
            IssueModel.countDocuments({
                status: { $in: [IssueStatus.RESOLVED, IssueStatus.COMPLETED] },
            }),
            IssueModel.find({})
                .sort({ updatedAt: -1 })
                .limit(15)
                .select(
                    "title status visibility createdAt proposalOpenedAt proposalSelectedAt permissionApprovedAt goalReachedAt resolvedAt permissionReview.status permissionReview.submittedAt permissionReview.reviewedAt executionDetails.actualStartedAt executionDetails.completionStatus executionDetails.completionSubmittedAt executionDetails.completionReviewedAt executionDetails.activePostponementRequest.status executionDetails.activePostponementRequest.requestedAt executionDetails.activePostponementRequest.reviewedAt"
                )
                .lean(),
            ProviderWalletTransactionModel.find({ status: "COMPLETED" })
                .sort({ createdAt: -1 })
                .limit(12)
                .populate("issueId", "title")
                .lean(),
            UserModel.find({
                "providerProfile.status.submittedAt": { $exists: true },
            })
                .sort({
                    "providerProfile.status.reviewedAt": -1,
                    "providerProfile.status.submittedAt": -1,
                })
                .limit(10)
                .select("fullName providerProfile.identity.providerName providerProfile.status")
                .lean(),
            UserModel.find({ roles: Role.ADMIN }).select("_id").lean(),
        ]);

        const inWindowLimit = Math.max(0, 8 - eligibleDocs.length);
        const inWindowDocs =
            inWindowLimit > 0
                ? await IssueModel.find({
                    status: IssueStatus.REPORTED,
                    createdAt: { $gt: threshold },
                })
                    .populate("category", "name")
                    .populate("createdBy", "fullName email")
                    .sort({ createdAt: 1, _id: 1 })
                    .limit(inWindowLimit)
                : [];

        const mapReportedDoc = (doc: IssueDocument): AdminDashboardRawReportedItem => {
            const categoryPop = doc.category as unknown as
                | { _id?: Types.ObjectId; name?: string }
                | Types.ObjectId;
            const creatorPop = doc.createdBy as unknown as
                | { _id?: Types.ObjectId; fullName?: string; email?: string }
                | Types.ObjectId;
            return {
                issue: IssueMapper.toEntity(doc),
                categoryName:
                    categoryPop && typeof categoryPop === "object" && "name" in categoryPop && categoryPop.name
                        ? categoryPop.name
                        : "Uncategorized",
                reporterName:
                    creatorPop && typeof creatorPop === "object" && "fullName" in creatorPop && creatorPop.fullName
                        ? creatorPop.fullName
                        : "Citizen Reporter",
                reporterEmail:
                    creatorPop && typeof creatorPop === "object" && "email" in creatorPop
                        ? creatorPop.email
                        : undefined,
            };
        };

        const recentReportedItems: AdminDashboardRawReportedItem[] = [
            ...eligibleDocs.map(mapReportedDoc),
            ...inWindowDocs.map(mapReportedDoc),
        ];

        const [
            readyForOperationalReleaseItems,
            postponementRequests,
            awaitingCompletionReviews,
            ngoOwnFundedPlannedItems,
        ] = await Promise.all([
            this._hydrateAdminReleaseIssues(readyReleaseDocs),
            this._hydrateAdminReleaseIssues(postponementDocs),
            this._hydrateAdminReleaseIssues(awaitingCompletionDocs),
            this._hydrateAdminReleaseIssues(ngoOwnFundedDocs),
        ]);

        // Batch check release exceptions across community-funded planned/resolved issues
        const releaseCandidateIds = communityReleaseCandidates.map((c) => c._id);
        const releaseTxAgg =
            releaseCandidateIds.length > 0
                ? await ProviderWalletTransactionModel.aggregate<{
                    _id: { issueId: Types.ObjectId; type: "OPERATIONAL_SUPPORT" | "COMPLETION_RELEASE" };
                    totalPaise: number;
                }>([
                    {
                        $match: {
                            issueId: { $in: releaseCandidateIds },
                            status: "COMPLETED",
                            direction: "CREDIT",
                        },
                    },
                    {
                        $group: {
                            _id: { issueId: "$issueId", type: "$type" },
                            totalPaise: { $sum: "$amountPaise" },
                        },
                    },
                ])
                : [];

        const txByIssue = new Map<string, { opPaise: number; compPaise: number }>();
        for (const row of releaseTxAgg) {
            const iid = row._id.issueId.toString();
            const curr = txByIssue.get(iid) ?? { opPaise: 0, compPaise: 0 };
            if (row._id.type === "OPERATIONAL_SUPPORT") {
                curr.opPaise += toSafeIntPaise(row.totalPaise);
            } else if (row._id.type === "COMPLETION_RELEASE") {
                curr.compPaise += toSafeIntPaise(row.totalPaise);
            }
            txByIssue.set(iid, curr);
        }

        const releaseExceptionItems: AdminDashboardRawReleaseExceptionItem[] = [];
        let missingOperationalReleaseCount = 0;
        let missingCompletionReleaseCount = 0;

        for (const candidate of communityReleaseCandidates) {
            const iid = candidate._id.toString();
            const txTotals = txByIssue.get(iid) ?? { opPaise: 0, compPaise: 0 };
            const state = computeProjectReleaseState({
                status: candidate.status,
                fundingSnapshot: candidate.fundingSnapshot as unknown as Issue["fundingSnapshot"],
                completionStatus: candidate.executionDetails?.completionStatus,
                completedOperationalPaise: txTotals.opPaise,
                completedCompletionPaise: txTotals.compPaise,
            });
            const missingOp = state.operationalStage === "ANOMALY_MISSING_CREDIT";
            const missingComp = state.completionStage === "ANOMALY_MISSING_CREDIT";
            if (missingOp) missingOperationalReleaseCount += 1;
            if (missingComp) missingCompletionReleaseCount += 1;
            if (missingOp || missingComp) {
                releaseExceptionItems.push({
                    issueId: iid,
                    title: candidate.title,
                    status: candidate.status,
                    executionStatus: candidate.executionDetails?.executionStatus,
                    missingOperationalRelease: missingOp,
                    missingCompletionRelease: missingComp,
                });
            }
        }

        // Batch wallet reconciliation check
        const creditMap = new Map<string, number>();
        for (const row of walletTxAgg) {
            creditMap.set(row._id.toString(), toSafeIntPaise(row.credits));
        }

        const walletDiscrepancyItems: AdminDashboardRawWalletDiscrepancyItem[] = [];
        for (const w of walletDocs) {
            const pop = w.providerUserId as unknown as
                | {
                    _id?: Types.ObjectId;
                    fullName?: string;
                    providerProfile?: { identity?: { providerName?: string } };
                }
                | Types.ObjectId;
            const pid =
                pop && typeof pop === "object" && "_id" in pop && pop._id
                    ? pop._id.toString()
                    : String(w.providerUserId);
            const providerName =
                pop && typeof pop === "object" && "fullName" in pop
                    ? pop.providerProfile?.identity?.providerName || pop.fullName || "Service Provider"
                    : "Service Provider";

            const report = reconcileProviderWallet({
                storedBalancePaise: w.balancePaise,
                storedTotalCreditedPaise: w.totalCreditedPaise,
                completedCreditsPaise: creditMap.get(pid) ?? 0,
                completedDebitsPaise: 0,
            });
            if (!report.isReconciled) {
                walletDiscrepancyItems.push({
                    providerUserId: pid,
                    providerName,
                    discrepancyPaise: report.discrepancyPaise,
                    warnings: report.warnings,
                });
            }
        }

        // Admin notifications across platform admins
        const adminIds = adminUserDocs.map((a) => a._id);
        const adminNotificationDocs =
            adminIds.length > 0
                ? await NotificationModel.find({ recipientId: { $in: adminIds } })
                    .sort({ createdAt: -1 })
                    .limit(20)
                    .lean()
                : [];

        const execMap = new Map(executionBucketAgg.map((b) => [b._id, b.count]));
        const closedFacet = closedWindowFacetResult[0];

        return {
            awaitingVerificationEligibleCount,
            awaitingVerificationInWindowCount,
            recentReportedItems,
            closedWindowsAwaitingSelectionCount: closedFacet?.awaitingSelectionCount?.[0]?.count ?? 0,
            closedWindowsZeroProposalsCount: closedFacet?.zeroProposalExpiredCount?.[0]?.count ?? 0,
            closedWindowsAwaitingSelection: closedFacet?.awaitingSelectionItems ?? [],
            closedWindowsNoProposals: closedFacet?.noProposalItems ?? [],
            nocReviewsPendingCount,
            readyForOperationalReleaseCount,
            readyForOperationalReleaseItems,
            completionAndPostponementUniqueCount,
            completionPendingCount,
            postponementPendingCount,
            executionStatusCounts: {
                upcomingCount: execMap.get(ExecutionStatus.UPCOMING) ?? 0,
                rescheduledCount: execMap.get(ExecutionStatus.RESCHEDULED) ?? 0,
                postponedCount: execMap.get(ExecutionStatus.POSTPONED) ?? 0,
                ongoingCount: execMap.get(ExecutionStatus.ONGOING) ?? 0,
                delayedCount: execMap.get(ExecutionStatus.DELAYED) ?? 0,
            },
            postponementRequests,
            awaitingCompletionReviews,
            ngoOwnFundedPlannedCount,
            ngoOwnFundedPlannedItems,
            delayedItems: delayedDocs.map(IssueMapper.toEntity),
            delayedCount,
            missingScheduleItems: missingScheduleDocs.map(IssueMapper.toEntity),
            missingScheduleCount,
            releaseExceptionItems,
            missingOperationalReleaseCount,
            missingCompletionReleaseCount,
            walletDiscrepancyItems,
            pendingProviderApplicationsCount,
            resolvedProjectsCount,
            activityRecords: {
                issues: recentIssueDocs.map((doc) => ({
                    id: doc._id.toString(),
                    title: doc.title,
                    status: doc.status,
                    visibility: doc.visibility,
                    createdAt: doc.createdAt,
                    proposalOpenedAt: doc.proposalOpenedAt,
                    proposalSelectedAt: doc.proposalSelectedAt,
                    permissionApprovedAt: doc.permissionApprovedAt,
                    goalReachedAt: doc.goalReachedAt,
                    resolvedAt: doc.resolvedAt,
                    permissionReviewStatus: doc.permissionReview?.status,
                    permissionSubmittedAt: doc.permissionReview?.submittedAt,
                    permissionReviewedAt: doc.permissionReview?.reviewedAt,
                    actualStartedAt: doc.executionDetails?.actualStartedAt,
                    completionStatus: doc.executionDetails?.completionStatus,
                    completionSubmittedAt: doc.executionDetails?.completionSubmittedAt,
                    completionReviewedAt: doc.executionDetails?.completionReviewedAt,
                    postponementRequestStatus: doc.executionDetails?.activePostponementRequest?.status,
                    postponementRequestedAt: doc.executionDetails?.activePostponementRequest?.requestedAt,
                    postponementReviewedAt: doc.executionDetails?.activePostponementRequest?.reviewedAt,
                })),
                walletTransactions: recentWalletTxs.map((tx) => {
                    const issuePop = tx.issueId as unknown as
                        | { _id?: Types.ObjectId; title?: string }
                        | Types.ObjectId;
                    const iid =
                        issuePop && typeof issuePop === "object" && "_id" in issuePop && issuePop._id
                            ? issuePop._id.toString()
                            : String(tx.issueId);
                    const ititle =
                        issuePop && typeof issuePop === "object" && "title" in issuePop && issuePop.title
                            ? issuePop.title
                            : "Civic Project";
                    return {
                        id: tx._id.toString(),
                        issueId: iid,
                        issueTitle: ititle,
                        type: tx.type,
                        amountPaise: tx.amountPaise,
                        createdAt: tx.createdAt,
                    };
                }),
                providerApplications: recentApplicationDocs.map((u) => ({
                    userId: u._id.toString(),
                    displayName: u.providerProfile?.identity?.providerName || u.fullName,
                    applicationStatus:
                        u.providerProfile?.status?.applicationStatus ?? ApplicationStatus.UNDER_REVIEW,
                    submittedAt: u.providerProfile?.status?.submittedAt,
                    reviewedAt: u.providerProfile?.status?.reviewedAt,
                })),
                adminNotifications: adminNotificationDocs.map((n) => ({
                    id: n._id.toString(),
                    type: n.type as NotificationType,
                    title: n.title,
                    message: n.message,
                    issueId: n.issueId?.toString(),
                    proposalId: n.proposalId?.toString(),
                    createdAt: n.createdAt,
                })),
            },
        };
    }
}
