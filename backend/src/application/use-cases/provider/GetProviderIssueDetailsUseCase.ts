import type { IIssueRepository } from "../../../domain/interface/IIssueRepository.ts";
import type { IProposalRepository } from "../../../domain/interface/IProposalRepository.ts";
import type { IStorageService } from "../../services/IStorageService.ts";
import type { ProviderIssueResponseDTO } from "../../dto/provider/ProviderIssueResponseDTO.ts";
import type { IGetProviderIssueDetailsUseCase } from "../usecase interfaces/provider/IGetProviderIssueDetailsUseCase.ts";
import { IssueAppMapper } from "../../mappers/IssueAppMapper.ts";
import { ProposalAppMapper } from "../../mappers/ProposalAppMapper.ts";
import { refreshUploadedFileUrls } from "../../services/refreshUploadedFileUrls.ts";
import ApiError from "../../../shared/utils/apiError.ts";
import { HttpStatusCode } from "../../../shared/enums/HttpStatusCode.ts";
import { IssueStatus } from "../../../domain/enums/IssueStatus.ts";
import { IssueVisibility } from "../../../domain/enums/IssueVisibility.ts";
import { ProposalStatus } from "../../../domain/enums/ProposalStatus.ts";

export class GetProviderIssueDetailsUseCase implements IGetProviderIssueDetailsUseCase {
    constructor(
        private readonly _issueRepository: IIssueRepository,
        private readonly _proposalRepository: IProposalRepository,
        private readonly _storageService: IStorageService
    ) {}

    async execute(issueId: string, providerId: string): Promise<ProviderIssueResponseDTO> {
        const issue = await this._issueRepository.findById(issueId);
        if (!issue) {
            throw new ApiError(HttpStatusCode.NOT_FOUND, "Issue not found");
        }

        if (issue.visibility === IssueVisibility.PRIVATE && issue.status === IssueStatus.REPORTED) {
            throw new ApiError(
                HttpStatusCode.FORBIDDEN,
                "Service providers cannot access unverified private issues"
            );
        }

        if (issue.status === IssueStatus.REJECTED) {
            throw new ApiError(
                HttpStatusCode.FORBIDDEN,
                "Service providers cannot view rejected issues"
            );
        }

        const [existingProposal, proposalCount, selectedProposal] = await Promise.all([
            this._proposalRepository.findByIssueAndProvider(issueId, providerId),
            this._proposalRepository.countSubmittedByIssue(issueId),
            issue.selectedProposalId
                ? this._proposalRepository.findById(issue.selectedProposalId)
                : Promise.resolve(null),
        ]);

        const isSelectedProvider = Boolean(
            selectedProposal &&
            selectedProposal.status === ProposalStatus.SELECTED &&
            selectedProposal.providerId === providerId
        );

        const hasNonWithdrawnProposal = Boolean(
            existingProposal && existingProposal.status !== ProposalStatus.WITHDRAWN
        );

        if (
            issue.visibility === IssueVisibility.PRIVATE &&
            issue.status !== IssueStatus.VERIFIED &&
            !isSelectedProvider &&
            !hasNonWithdrawnProposal
        ) {
            throw new ApiError(
                HttpStatusCode.FORBIDDEN,
                "You do not have permission to view this private issue"
            );
        }

        const response = IssueAppMapper.toResponse(issue, {
            includeRejectionReason: false,
            includePrivateExecutionData: isSelectedProvider,
        });

        const urlCache = new Map<string, string>();
        const [refreshedImages, refreshedCompletionProofs, refreshedActiveProof] = await Promise.all([
            refreshUploadedFileUrls(response.images, this._storageService, urlCache),
            isSelectedProvider && response.executionDetails?.completionProofs?.length
                ? refreshUploadedFileUrls(
                      response.executionDetails.completionProofs,
                      this._storageService,
                      urlCache
                  )
                : Promise.resolve(undefined),
            isSelectedProvider && response.executionDetails?.activePostponementRequest?.proofDocument
                ? refreshUploadedFileUrls(
                      [response.executionDetails.activePostponementRequest.proofDocument],
                      this._storageService,
                      urlCache
                  ).then((arr) => arr[0])
                : Promise.resolve(undefined),
        ]);

        const refreshedHistory =
            isSelectedProvider && response.executionDetails?.postponementHistory?.length
                ? await Promise.all(
                      response.executionDetails.postponementHistory.map(async (entry) => {
                          const refreshed = await refreshUploadedFileUrls(
                              [entry.proofDocument],
                              this._storageService,
                              urlCache
                          );
                          return {
                              ...entry,
                              proofDocument: refreshed[0] ?? entry.proofDocument,
                          };
                      })
                  )
                : response.executionDetails?.postponementHistory;

        const hasSubmittedProposal = Boolean(
            existingProposal && existingProposal.status !== ProposalStatus.WITHDRAWN
        );

        return {
            ...response,
            images: refreshedImages,
            ...(response.executionDetails
                ? {
                    executionDetails: {
                        ...response.executionDetails,
                        ...(refreshedCompletionProofs ? { completionProofs: refreshedCompletionProofs } : {}),
                        ...(response.executionDetails.activePostponementRequest && refreshedActiveProof
                            ? {
                                activePostponementRequest: {
                                    ...response.executionDetails.activePostponementRequest,
                                    proofDocument: refreshedActiveProof,
                                },
                            }
                            : {}),
                        ...(refreshedHistory ? { postponementHistory: refreshedHistory } : {}),
                    },
                }
                : {}),
            ...(isSelectedProvider && selectedProposal
                ? { selectedProposal: ProposalAppMapper.toPublicSelectedProposal(selectedProposal) }
                : {}),
            isSelectedProvider,
            hasSubmittedProposal,
            proposalCount,
            hasExpressedInterest: hasSubmittedProposal,
        };
    }
}

export default GetProviderIssueDetailsUseCase;
