import { Types } from "mongoose";
import type { IIssueRepository } from "../../../domain/interface/IIssueRepository.ts";
import type { IPrivateIssueMemberRepository } from "../../../domain/interface/IPrivateIssueMemberRepository.ts";
import { UserModel } from "../../../infrastructure/models/UserModel.ts";
import { IssueVisibility } from "../../../domain/enums/IssueVisibility.ts";
import { IssueStatus } from "../../../domain/enums/IssueStatus.ts";
import { AccountStatus } from "../../../domain/enums/AccountStatus.ts";
import ApiError from "../../../shared/utils/apiError.ts";
import { HttpStatusCode } from "../../../shared/enums/HttpStatusCode.ts";

export interface AutocompleteUserDTO {
    id: string;
    fullName: string;
    profileImage?: string | undefined;
}

export class SearchPrivateIssueUsersUseCase {
    constructor(
        private readonly _issueRepository: IIssueRepository,
        private readonly _memberRepository: IPrivateIssueMemberRepository
    ) {}

    async execute(
        issueId: string,
        requestingUserId: string,
        rawQuery: string
    ): Promise<AutocompleteUserDTO[]> {
        if (!requestingUserId) {
            throw new ApiError(HttpStatusCode.UNAUTHORIZED, "Authentication required");
        }

        const issue = await this._issueRepository.findById(issueId);
        if (!issue) {
            throw new ApiError(HttpStatusCode.NOT_FOUND, "Issue not found");
        }

        if (issue.visibility !== IssueVisibility.PRIVATE) {
            throw new ApiError(HttpStatusCode.BAD_REQUEST, "User search is only available for private issues");
        }

        if (issue.status !== IssueStatus.VERIFIED) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                "Members can only be searched and added after the private issue is verified"
            );
        }

        if (issue.createdBy !== requestingUserId) {
            throw new ApiError(
                HttpStatusCode.FORBIDDEN,
                "Only the original reporter can search and add members to this private issue"
            );
        }

        const normalizedQuery = rawQuery.trim();
        if (normalizedQuery.length < 2) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                "Search query must be at least 2 characters"
            );
        }

        const escaped = normalizedQuery.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const existingMemberIds = await this._memberRepository.getMemberUserIds(issueId);
        const excludedIds = [requestingUserId, ...existingMemberIds]
            .filter((id) => Types.ObjectId.isValid(id))
            .map((id) => new Types.ObjectId(id));

        const users = await UserModel.find({
            _id: { $nin: excludedIds },
            accountStatus: AccountStatus.ACTIVE,
            isVerified: true,
            fullName: { $regex: `^${escaped}`, $options: "i" },
        })
            .select("_id fullName providerProfile.documents.profileImage")
            .limit(10)
            .lean();

        return users.map((u) => ({
            id: u._id.toString(),
            fullName: u.fullName,
            profileImage: u.providerProfile?.documents?.profileImage?.url,
        }));
    }
}
