import type { Issue } from "../../domain/entities/Issue.ts";
import type { IPrivateIssueMemberRepository } from "../../domain/interface/IPrivateIssueMemberRepository.ts";
import { IssueVisibility } from "../../domain/enums/IssueVisibility.ts";
import { IssueStatus } from "../../domain/enums/IssueStatus.ts";
import { Role } from "../../domain/enums/Role.ts";
import ApiError from "../../shared/utils/apiError.ts";
import { HttpStatusCode } from "../../shared/enums/HttpStatusCode.ts";

export class PrivateIssueAccessPolicy {
    constructor(
        private readonly _memberRepository: IPrivateIssueMemberRepository
    ) {}

    isReporter(issue: Issue, userId?: string): boolean {
        return Boolean(userId && issue.createdBy === userId);
    }

    async isActiveMember(issueId: string, userId?: string): Promise<boolean> {
        if (!userId || !issueId) return false;
        return this._memberRepository.isMember(issueId, userId);
    }

    async canViewIssue(
        issue: Issue,
        userId?: string,
        userRoles?: Role[]
    ): Promise<boolean> {
        const isCreator = this.isReporter(issue, userId);
        const isAdmin = Boolean(userRoles?.includes(Role.ADMIN));

        if (issue.status === IssueStatus.REJECTED) {
            return isCreator || isAdmin;
        }

        if (issue.visibility === IssueVisibility.PUBLIC) {
            return true;
        }

        // PRIVATE issue in pre-approval 24h interaction period (REPORTED)
        if (issue.status === IssueStatus.REPORTED) {
            return true;
        }

        // Post-approval PRIVATE issue: reporter, admin, or explicitly added active member
        if (isCreator || isAdmin) {
            return true;
        }

        if (issue.id && userId) {
            return this.isActiveMember(issue.id, userId);
        }

        return false;
    }

    async assertCanViewIssue(
        issue: Issue,
        userId?: string,
        userRoles?: Role[]
    ): Promise<void> {
        const allowed = await this.canViewIssue(issue, userId, userRoles);
        if (!allowed) {
            if (issue.status === IssueStatus.REJECTED) {
                throw new ApiError(
                    HttpStatusCode.FORBIDDEN,
                    "You do not have permission to view this rejected issue"
                );
            }
            throw new ApiError(
                HttpStatusCode.FORBIDDEN,
                "You do not have permission to view this private issue"
            );
        }
    }

    async canDonateToIssue(issue: Issue, userId?: string): Promise<boolean> {
        if (!userId || !issue.id) return false;
        if (issue.visibility === IssueVisibility.PUBLIC) {
            return true;
        }
        if (this.isReporter(issue, userId)) {
            return true;
        }
        return this.isActiveMember(issue.id, userId);
    }

    async assertCanDonateToIssue(issue: Issue, userId?: string): Promise<void> {
        const allowed = await this.canDonateToIssue(issue, userId);
        if (!allowed) {
            throw new ApiError(
                HttpStatusCode.FORBIDDEN,
                "You do not have permission to donate to this private issue"
            );
        }
    }

    async canRegisterForActivity(issue: Issue, userId?: string): Promise<boolean> {
        if (!userId || !issue.id) return false;
        if (issue.visibility === IssueVisibility.PUBLIC) {
            return true;
        }
        if (this.isReporter(issue, userId)) {
            return true;
        }
        return this.isActiveMember(issue.id, userId);
    }

    async assertCanRegisterForActivity(issue: Issue, userId?: string): Promise<void> {
        const allowed = await this.canRegisterForActivity(issue, userId);
        if (!allowed) {
            throw new ApiError(
                HttpStatusCode.FORBIDDEN,
                "Only the reporter and added members can register for this private community activity"
            );
        }
    }
}
