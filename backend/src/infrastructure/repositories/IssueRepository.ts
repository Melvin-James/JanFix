import { Types, type QueryFilter, type ClientSession, type QueryOptions } from "mongoose";
import type {
    IIssueRepository,
    IssueFilters,
    AdminIssueFilters,
    ReviewEligibleIssueItem,
    ProviderGoalReachedIssueItem,
    AdminFundReleaseIssueItem,
    AdminAwaitingCompletionFilters,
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
import { getReviewEligibilityThreshold } from "../../shared/utils/issueEligibility.ts";
import { PROPOSAL_SUBMISSION_WINDOW_MS } from "../../shared/constants/proposal.constants.ts";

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
            IssueStatus.FUNDRAISING,
            IssueStatus.PLANNED,
            IssueStatus.ONGOING,
            IssueStatus.COMPLETED,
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
        filters?: { category?: string | undefined; search?: string | undefined; visibility?: string | undefined }
    ): Promise<PaginatedResult<Issue>> {
        const safePage = Number.isInteger(page) && page > 0 ? page : 1;
        const safePageSize = Number.isInteger(pageSize) && pageSize > 0 ? Math.min(pageSize, 100) : 10;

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
                    $in: providerCategoryIds.map(
                        (id) => new Types.ObjectId(id)
                    ),
                },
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

        if(filters?.visibility && filters.visibility !== "ALL" ) {
            andConditions.push({ visibility: filters.visibility});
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
            "fundingSnapshot.fundingType": ProposalFundingType.COMMUNITY_FUNDING,
            selectedProposalId: { $exists: true, $ne: null },
            "fundingSnapshot.operationalSupportReleasedAt": { $exists: true, $ne: null },
            "fundingSnapshot.finalReleaseCreditedAt": { $exists: false },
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
        const [pendingPostponementCount, delayedWorkCount, missingScheduleCount] = await Promise.all([
            IssueModel.countDocuments({
                ...base,
                "executionDetails.executionStatus": ExecutionStatus.POSTPONEMENT_REQUESTED,
            }),
            IssueModel.countDocuments({
                ...base,
                "executionDetails.executionStatus": ExecutionStatus.DELAYED,
            }),
            IssueModel.countDocuments({
                ...base,
                $or: [
                    { "executionDetails.activeSchedule.scheduledStartAt": { $exists: false } },
                    { "executionDetails.activeSchedule.scheduledStartAt": null },
                ],
            }),
        ]);
        return { pendingPostponementCount, delayedWorkCount, missingScheduleCount };
    }
}
