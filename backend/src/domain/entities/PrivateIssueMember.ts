export interface PrivateIssueMember {
    id?: string;
    issueId: string;
    userId: string;
    addedBy: string;
    addedAt: Date;
    createdAt?: Date;
    updatedAt?: Date;
}

export interface PrivateIssueMemberWithUser {
    id: string;
    issueId: string;
    userId: string;
    fullName: string;
    profileImage?: string | undefined;
    addedBy: string;
    addedAt: Date;
}
