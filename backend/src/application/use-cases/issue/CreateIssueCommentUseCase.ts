import { Types } from "mongoose";
import type { IIssueRepository } from "../../../domain/interface/IIssueRepository.ts";
import type { IIssueCommentRepository } from "../../../domain/interface/IIssueCommentRepository.ts";
import type { IssueCommentResponseDTO } from "../../dto/issue/IssueCommentResponseDTO.ts";
import type { ICreateIssueCommentUseCase } from "../usecase interfaces/issue/ICreateIssueCommentUseCase.ts";
import type { PrivateIssueAccessPolicy } from "../../services/PrivateIssueAccessPolicy.ts";
import ApiError from "../../../shared/utils/apiError.ts";
import { HttpStatusCode } from "../../../shared/enums/HttpStatusCode.ts";
import { IssueVisibility } from "../../../domain/enums/IssueVisibility.ts";
import { IssueStatus } from "../../../domain/enums/IssueStatus.ts";
import { ISSUE_COMMENT_LIMITS } from "../../../shared/constants/issueComment.constants.ts";
import { isIssueInteractionOpen } from "../../../shared/utils/issueEligibility.ts";

export class CreateIssueCommentUseCase implements ICreateIssueCommentUseCase {
    constructor(
        private readonly _issueRepository: IIssueRepository,
        private readonly _issueCommentRepository: IIssueCommentRepository,
        private readonly _privateAccessPolicy?: PrivateIssueAccessPolicy
    ) {}

    async execute(issueId: string, userId: string, body: string): Promise<IssueCommentResponseDTO> {
        if (!Types.ObjectId.isValid(issueId)) {
            throw new ApiError(HttpStatusCode.BAD_REQUEST, "Invalid issue ID format");
        }

        if (!Types.ObjectId.isValid(userId)) {
            throw new ApiError(HttpStatusCode.BAD_REQUEST, "Invalid user ID format");
        }

        const issue = await this._issueRepository.findById(issueId);
        if (!issue) {
            throw new ApiError(HttpStatusCode.NOT_FOUND, "Issue not found");
        }

        const isCreator = Boolean(issue.createdBy === userId);

        // Enforce issue visibility rules across all post-approval states
        const isApprovedPrivateIssue =
            issue.visibility === IssueVisibility.PRIVATE &&
            issue.status !== IssueStatus.REPORTED &&
            issue.status !== IssueStatus.REJECTED;

        if (isApprovedPrivateIssue && !isCreator) {
            const isMember = this._privateAccessPolicy
                ? await this._privateAccessPolicy.isActiveMember(issueId, userId)
                : false;
            if (!isMember) {
                throw new ApiError(HttpStatusCode.FORBIDDEN, "You do not have permission to view this private issue");
            }
        }

        // Enforce 24-hour interaction window based on server-controlled issue creation timestamp
        if (issue.createdAt && !isIssueInteractionOpen(issue.createdAt)) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                "The 24-hour interaction window for this issue has closed"
            );
        }

        const trimmedBody = (body || "").trim();
        if (trimmedBody.length < ISSUE_COMMENT_LIMITS.MIN_LENGTH) {
            throw new ApiError(HttpStatusCode.BAD_REQUEST, "Comment body cannot be empty");
        }

        if (trimmedBody.length > ISSUE_COMMENT_LIMITS.MAX_LENGTH) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                `Comment exceeds maximum length of ${ISSUE_COMMENT_LIMITS.MAX_LENGTH} characters`
            );
        }

        return await this._issueCommentRepository.createComment(issueId, userId, trimmedBody);
    }
}
export default CreateIssueCommentUseCase;
