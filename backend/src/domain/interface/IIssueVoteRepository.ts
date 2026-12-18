export interface IssueVoteSummary {
    upvoteCount: number;
    hasUpvoted: boolean;
}

export interface IIssueVoteRepository {
    addVote(issueId: string, userId: string): Promise<boolean>;
    removeVote(issueId: string, userId: string): Promise<boolean>;
    hasUserVoted(issueId: string, userId: string): Promise<boolean>;
    countByIssueId(issueId: string): Promise<number>;
    getVoteSummariesByIssueIds(
        issueIds: string[],
        userId?: string
    ): Promise<Map<string, IssueVoteSummary>>;
}
