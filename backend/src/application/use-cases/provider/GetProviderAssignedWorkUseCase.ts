import { Types } from "mongoose";
import type { IStorageService } from "../../services/IStorageService.ts";
import type { IssueResponseDTO, PublicSelectedProposalDTO } from "../../dto/issue/IssueResponseDTO.ts";
import { IssueStatus } from "../../../domain/enums/IssueStatus.ts";
import { ProposalFundingType } from "../../../domain/enums/ProposalFundingType.ts";
import { ProposalStatus } from "../../../domain/enums/ProposalStatus.ts";
import { ExecutionStatus } from "../../../domain/enums/ExecutionStatus.ts";
import { IssueModel } from "../../../infrastructure/models/IssueModel.ts";
import { ProposalModel } from "../../../infrastructure/models/ProposalModel.ts";
import { IssueMapper } from "../../../infrastructure/mappers/IssueMapper.ts";
import { ProposalMapper } from "../../../infrastructure/mappers/ProposalMapper.ts";
import { IssueAppMapper } from "../../mappers/IssueAppMapper.ts";
import { ProposalAppMapper } from "../../mappers/ProposalAppMapper.ts";
import { refreshUploadedFileUrls } from "../../services/refreshUploadedFileUrls.ts";
import type { UploadedFile } from "../../../domain/entities/UploadedFile.ts";

export interface ProviderAssignedWorkFilters {
    executionStatus?: string | undefined;
    search?: string | undefined;
}

export interface ProviderAssignedWorkItemDTO extends IssueResponseDTO {
    selectedProposal?: PublicSelectedProposalDTO | undefined;
}

export class GetProviderAssignedWorkUseCase {
    constructor(private readonly _storageService: IStorageService) {}

    private async _refreshFile(
        file: UploadedFile,
        urlCache: Map<string, string>
    ): Promise<UploadedFile> {
        const refreshed = await refreshUploadedFileUrls([file], this._storageService, urlCache);
        return refreshed[0] ?? file;
    }

    async execute(
        providerUserId: string,
        page = 1,
        limit = 10,
        filters?: ProviderAssignedWorkFilters
    ): Promise<{
        issues: ProviderAssignedWorkItemDTO[];
        total: number;
        page: number;
        limit: number;
        totalPages: number;
    }> {
        const safePage = Math.max(1, page);
        const safeLimit = Math.min(50, Math.max(1, limit));
        const skip = (safePage - 1) * safeLimit;

        if (!Types.ObjectId.isValid(providerUserId)) {
            return { issues: [], total: 0, page: safePage, limit: safeLimit, totalPages: 0 };
        }

        const selectedProposalDocs = await ProposalModel.find({
            providerId: new Types.ObjectId(providerUserId),
            status: ProposalStatus.SELECTED,
        });

        if (selectedProposalDocs.length === 0) {
            return { issues: [], total: 0, page: safePage, limit: safeLimit, totalPages: 0 };
        }

        const proposalMap = new Map<string, PublicSelectedProposalDTO>();
        const issueIds: Types.ObjectId[] = [];
        for (const pDoc of selectedProposalDocs) {
            const entity = ProposalMapper.toEntity(pDoc);
            if (entity.id) {
                proposalMap.set(entity.id, ProposalAppMapper.toPublicSelectedProposal(entity));
            }
            issueIds.push(pDoc.issueId);
        }

        const andConditions: Record<string, unknown>[] = [
            {
                $or: [
                    {
                        "fundingSnapshot.fundingType": ProposalFundingType.COMMUNITY_FUNDING,
                        "fundingSnapshot.operationalSupportReleasedAt": { $exists: true },
                    },
                    {
                        "fundingSnapshot.fundingType": ProposalFundingType.NGO_OWN_FUNDING,
                        status: { $in: [IssueStatus.PLANNED, IssueStatus.ONGOING] },
                    },
                ],
            },
        ];

        const query: Record<string, unknown> = {
            _id: { $in: issueIds },
            status: { $nin: [IssueStatus.RESOLVED, IssueStatus.COMPLETED] },
        };

        if (filters?.executionStatus && filters.executionStatus !== "ALL") {
            const requested = filters.executionStatus.toUpperCase();
            if (requested === ExecutionStatus.UPCOMING) {
                andConditions.push({
                    $or: [
                        { "executionDetails.executionStatus": ExecutionStatus.UPCOMING },
                        { "executionDetails.executionStatus": { $exists: false } },
                    ],
                });
            } else if (Object.values(ExecutionStatus).includes(requested as ExecutionStatus)) {
                andConditions.push({ "executionDetails.executionStatus": requested });
            }
        }

        if (filters?.search && filters.search.trim()) {
            const escaped = filters.search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            const regex = new RegExp(escaped, "i");
            andConditions.push({
                $or: [
                    { title: regex },
                    { description: regex },
                    { "location.city": regex },
                    { "location.address": regex },
                ],
            });
        }

        if (andConditions.length > 0) {
            query.$and = andConditions;
        }

        const [docs, total] = await Promise.all([
            IssueModel.find(query)
                .sort({ "executionDetails.activeSchedule.scheduledStartAt": 1, updatedAt: -1 })
                .skip(skip)
                .limit(safeLimit)
                .populate("category", "name"),
            IssueModel.countDocuments(query),
        ]);

        const urlCache = new Map<string, string>();

        const issues: ProviderAssignedWorkItemDTO[] = await Promise.all(
            docs.map(async (doc) => {
                const entity = IssueMapper.toEntity(doc);
                const response = IssueAppMapper.toResponse(entity, {
                    includeRejectionReason: false,
                    includePrivateExecutionData: true,
                });

                const [refreshedImages, refreshedProofs, refreshedActiveProof] = await Promise.all([
                    refreshUploadedFileUrls(response.images, this._storageService, urlCache),
                    response.executionDetails?.completionProofs?.length
                        ? refreshUploadedFileUrls(
                              response.executionDetails.completionProofs,
                              this._storageService,
                              urlCache
                          )
                        : Promise.resolve(undefined),
                    response.executionDetails?.activePostponementRequest?.proofDocument
                        ? this._refreshFile(
                              response.executionDetails.activePostponementRequest.proofDocument,
                              urlCache
                          )
                        : Promise.resolve(undefined),
                ]);

                const refreshedHistory = response.executionDetails?.postponementHistory?.length
                    ? await Promise.all(
                          response.executionDetails.postponementHistory.map(async (h) => ({
                              ...h,
                              proofDocument: await this._refreshFile(h.proofDocument, urlCache),
                          }))
                      )
                    : response.executionDetails?.postponementHistory;

                return {
                    ...response,
                    images: refreshedImages,
                    ...(response.executionDetails
                        ? {
                            executionDetails: {
                                ...response.executionDetails,
                                ...(refreshedProofs ? { completionProofs: refreshedProofs } : {}),
                                ...(response.executionDetails.activePostponementRequest &&
                                refreshedActiveProof
                                    ? {
                                        activePostponementRequest: {
                                            ...response.executionDetails.activePostponementRequest,
                                            proofDocument: refreshedActiveProof,
                                        },
                                    }
                                    : {}),
                                ...(refreshedHistory
                                    ? { postponementHistory: refreshedHistory }
                                    : {}),
                            },
                        }
                        : {}),
                    selectedProposal: response.selectedProposalId
                        ? proposalMap.get(response.selectedProposalId)
                        : undefined,
                };
            })
        );

        return {
            issues,
            total,
            page: safePage,
            limit: safeLimit,
            totalPages: Math.ceil(total / safeLimit),
        };
    }
}
