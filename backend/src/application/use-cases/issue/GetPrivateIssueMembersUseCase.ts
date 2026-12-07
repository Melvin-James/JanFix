import type { IIssueRepository } from "../../../domain/interface/IIssueRepository.ts";
import type { IPrivateIssueMemberRepository } from "../../../domain/interface/IPrivateIssueMemberRepository.ts";
import type { PrivateIssueMemberWithUser } from "../../../domain/entities/PrivateIssueMember.ts";
import { IssueVisibility } from "../../../domain/enums/IssueVisibility.ts";
import ApiError from "../../../shared/utils/apiError.ts";
import { HttpStatusCode } from "../../../shared/enums/HttpStatusCode.ts";

export class GetPrivateIssueMembersUseCase {
    constructor(
        private readonly _issueRepository: IIssueRepository,
        private readonly _memberRepository: IPrivateIssueMemberRepository
    ) {}

    async execute(
        issueId: string,
        requestingUserId: string
    ): Promise<PrivateIssueMemberWithUser[]> {
        const issue = await this._issueRepository.findById(issueId);
        if (!issue) {
            throw new ApiError(HttpStatusCode.NOT_FOUND, "Issue not found");
        }

        if (issue.visibility !== IssueVisibility.PRIVATE) {
            throw new ApiError(HttpStatusCode.BAD_REQUEST, "Not a private issue");
        }

        if (issue.createdBy !== requestingUserId) {
            throw new ApiError(
                HttpStatusCode.FORBIDDEN,
                "Only the original reporter can view the member list"
            );
        }

        return this._memberRepository.getMembersWithUserDetails(issueId);
    }
}
