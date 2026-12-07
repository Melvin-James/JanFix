import type {
    PrivateIssueMember,
    PrivateIssueMemberWithUser,
} from "../entities/PrivateIssueMember.ts";

export interface AddPrivateIssueMembersResult {
    addedUserIds: string[];
    alreadyMemberUserIds: string[];
}

export interface IPrivateIssueMemberRepository {
    addMembers(
        issueId: string,
        userIds: string[],
        addedBy: string
    ): Promise<AddPrivateIssueMembersResult>;

    isMember(issueId: string, userId: string): Promise<boolean>;

    getMemberUserIds(issueId: string): Promise<string[]>;

    getIssueIdsForUser(userId: string): Promise<string[]>;

    getMembersWithUserDetails(issueId: string): Promise<PrivateIssueMemberWithUser[]>;

    findByIssueAndUser(issueId: string, userId: string): Promise<PrivateIssueMember | null>;
}
