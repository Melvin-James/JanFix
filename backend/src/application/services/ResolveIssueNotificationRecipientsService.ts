import { Types } from "mongoose";
import type { IUserRepository } from "../../domain/interface/IUserRepository.ts";
import { UserRepository } from "../../infrastructure/repositories/UserRepository.ts";
import { PrivateIssueMemberModel } from "../../infrastructure/models/PrivateIssueMemberModel.ts";
import { CommunityActivityRegistrationModel } from "../../infrastructure/models/CommunityActivityRegistrationModel.ts";
import { DonationModel } from "../../infrastructure/models/DonationModel.ts";
import { DonationStatus } from "../../domain/enums/DonationStatus.ts";
import { IssueVisibility } from "../../domain/enums/IssueVisibility.ts";

export interface IssueRecipientContext {
    issueId: string;
    createdBy?: string | undefined;
    visibility?: IssueVisibility | undefined;
    isCommunityIssue?: boolean | undefined;
    excludeUserIds?: string[] | undefined;
}

/**
 * Resolves deduplicated recipient IDs for issue-related notifications:
 * reporter, private issue members, community activity participants, successful donors, and admins.
 */
export class ResolveIssueNotificationRecipientsService {
    constructor(
        private readonly _userRepository: IUserRepository = new UserRepository()
    ) {}

    async getAdminIds(excludeUserIds: string[] = []): Promise<string[]> {
        const excluded = new Set(excludeUserIds.filter(Boolean));
        const adminIds = await this._userRepository.findAdminIds();
        return Array.from(new Set(adminIds)).filter((id) => !excluded.has(id));
    }

    async getRelevantIssueUserIds(ctx: IssueRecipientContext): Promise<string[]> {
        if (!Types.ObjectId.isValid(ctx.issueId)) return [];
        const issueObjectId = new Types.ObjectId(ctx.issueId);
        const excluded = new Set((ctx.excludeUserIds ?? []).filter(Boolean));

        const [privateMemberIds, activityRegistrations, donorUserIds] = await Promise.all([
            ctx.visibility === IssueVisibility.PRIVATE
                ? PrivateIssueMemberModel.distinct("userId", { issueId: issueObjectId })
                : Promise.resolve([]),
            ctx.isCommunityIssue
                ? CommunityActivityRegistrationModel.distinct("userId", { issueId: issueObjectId })
                : Promise.resolve([]),
            DonationModel.distinct("userId", {
                issueId: issueObjectId,
                status: DonationStatus.SUCCEEDED,
            }),
        ]);

        const recipients = new Set<string>();
        if (ctx.createdBy && Types.ObjectId.isValid(ctx.createdBy)) {
            recipients.add(ctx.createdBy);
        }
        for (const id of [...privateMemberIds, ...activityRegistrations, ...donorUserIds]) {
            if (id) {
                recipients.add(id.toString());
            }
        }

        for (const ex of excluded) {
            recipients.delete(ex);
        }

        return Array.from(recipients);
    }
}
