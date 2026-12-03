import mongoose, { Types } from "mongoose";
import type {
    ICommunityActivityRegistrationRepository,
    RegistrationExecutionResult,
} from "../../domain/interface/ICommunityActivityRegistrationRepository.ts";
import {
    CommunityActivityRegistrationError,
} from "../../domain/interface/ICommunityActivityRegistrationRepository.ts";
import type { CommunityActivityRegistration } from "../../domain/entities/CommunityActivityRegistration.ts";
import { CommunityActivityRegistrationModel } from "../models/CommunityActivityRegistrationModel.ts";
import { CommunityActivityRegistrationMapper } from "../mappers/CommunityActivityRegistrationMapper.ts";
import { IssueModel } from "../models/IssueModel.ts";
import { ProposalModel } from "../models/ProposalModel.ts";
import { UserModel } from "../models/UserModel.ts";
import { IssueStatus } from "../../domain/enums/IssueStatus.ts";
import { ProposalStatus } from "../../domain/enums/ProposalStatus.ts";
import { NgoParticipationMode } from "../../domain/enums/NgoParticipationMode.ts";

export class CommunityActivityRegistrationRepository
    implements ICommunityActivityRegistrationRepository
{
    async registerParticipantAtomic(
        issueId: string,
        userId: string,
        normalizedPhoneNumber: string,
        serverNow: Date
    ): Promise<RegistrationExecutionResult> {
        if (!Types.ObjectId.isValid(issueId) || !Types.ObjectId.isValid(userId)) {
            throw new CommunityActivityRegistrationError("INVALID_ID", "Invalid issue or user identifier format");
        }

        const issueObjectId = new Types.ObjectId(issueId);
        const userObjectId = new Types.ObjectId(userId);

        const MAX_RETRIES = 5;
        let lastError: unknown;

        for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
            const session = await mongoose.startSession();
            session.startTransaction();

            try {
                // 1. Validate user exists within transaction
                const user = await UserModel.findById(userObjectId).session(session);
                if (!user) {
                    throw new CommunityActivityRegistrationError("USER_NOT_FOUND", "Authenticated user not found");
                }

                // 2. Validate issue exists within transaction
                const issue = await IssueModel.findById(issueObjectId).session(session);
                if (!issue) {
                    throw new CommunityActivityRegistrationError("ISSUE_NOT_FOUND", "Civic issue not found");
                }

                // 3. Validate issue is designated as an open community activity
                if (!issue.isCommunityIssue) {
                    throw new CommunityActivityRegistrationError(
                        "NOT_COMMUNITY_ISSUE",
                        "This issue is not designated as an open community activity"
                    );
                }

                // 4. Validate registration eligibility based on issue lifecycle
                const eligibleStatuses = [IssueStatus.FUNDRAISING, IssueStatus.PLANNED, IssueStatus.ONGOING];
                if (!eligibleStatuses.includes(issue.status)) {
                    throw new CommunityActivityRegistrationError(
                        "REGISTRATION_CLOSED",
                        `Community activity registration is closed (current issue status: ${issue.status})`
                    );
                }

                // 5. Validate selected proposal
                if (!issue.selectedProposalId) {
                    throw new CommunityActivityRegistrationError(
                        "PROPOSAL_NOT_FOUND",
                        "No selected proposal associated with this community activity"
                    );
                }

                const proposal = await ProposalModel.findById(issue.selectedProposalId).session(session);
                if (!proposal || proposal.status !== ProposalStatus.SELECTED) {
                    throw new CommunityActivityRegistrationError(
                        "PROPOSAL_NOT_FOUND",
                        "The selected proposal is invalid or not in SELECTED status"
                    );
                }

                if (proposal.issueId.toString() !== issueObjectId.toString()) {
                    throw new CommunityActivityRegistrationError(
                        "PROPOSAL_NOT_FOUND",
                        "The selected proposal does not belong to this issue"
                    );
                }

                if (proposal.ngoDetails?.participationMode !== NgoParticipationMode.OPEN_COMMUNITY) {
                    throw new CommunityActivityRegistrationError(
                        "INVALID_PARTICIPATION_MODE",
                        "This activity's selected proposal is not configured for OPEN_COMMUNITY participation"
                    );
                }

                const expectedParticipants = proposal.ngoDetails?.expectedParticipants;
                if (!expectedParticipants || expectedParticipants <= 0) {
                    throw new CommunityActivityRegistrationError(
                        "INVALID_CAPACITY",
                        "Selected proposal does not specify a valid expected participant capacity"
                    );
                }

                // 6. Check if user is already registered (fast check within session)
                const existingReg = await CommunityActivityRegistrationModel.findOne({
                    issueId: issueObjectId,
                    userId: userObjectId,
                }).session(session);

                if (existingReg) {
                    throw new CommunityActivityRegistrationError(
                        "ALREADY_REGISTERED",
                        "You are already registered for this community activity"
                    );
                }

                // 7. Atomic capacity reservation on Issue
                // Only increments if current count is strictly less than expected participants,
                // or if communityParticipantCount is not yet initialized on legacy Issue documents.
                const updatedIssue = await IssueModel.findOneAndUpdate(
                    {
                        _id: issueObjectId,
                        $or: [
                            { communityParticipantCount: { $lt: expectedParticipants } },
                            { communityParticipantCount: { $exists: false } },
                        ],
                    },
                    {
                        $inc: { communityParticipantCount: 1 },
                    },
                    { session, returnDocument: "after" }
                );

                if (!updatedIssue) {
                    throw new CommunityActivityRegistrationError(
                        "CAPACITY_FULL",
                        "Community activity participant capacity has been reached"
                    );
                }

                // 8. Create registration document within session
                const [regDoc] = await CommunityActivityRegistrationModel.create(
                    [
                        {
                            issueId: issueObjectId,
                            userId: userObjectId,
                            registeredAt: serverNow,
                        },
                    ],
                    { session }
                );

                if (!regDoc) {
                    throw new CommunityActivityRegistrationError(
                        "CONCURRENT_CONFLICT",
                        "Failed to create community activity registration"
                    );
                }

                // 9. Persist user's phone number within session
                if (normalizedPhoneNumber) {
                    await UserModel.findByIdAndUpdate(
                        userObjectId,
                        { $set: { phoneNumber: normalizedPhoneNumber } },
                        { session }
                    );
                }

                // 10. Commit transaction
                await session.commitTransaction();

                const currentParticipantCount = updatedIssue.communityParticipantCount;
                const remainingSlots = Math.max(0, expectedParticipants - currentParticipantCount);

                return {
                    registration: CommunityActivityRegistrationMapper.toEntity(regDoc),
                    participantCount: currentParticipantCount,
                    maxCapacity: expectedParticipants,
                    remainingSlots,
                };
            } catch (error: unknown) {
                await session.abortTransaction();
                lastError = error;

                // Handle TransientTransactionError / WriteConflict with retry
                const isTransient =
                    typeof error === "object" &&
                    error !== null &&
                    (("hasErrorLabel" in error &&
                        typeof (error as { hasErrorLabel: (label: string) => boolean }).hasErrorLabel === "function" &&
                        (error as { hasErrorLabel: (label: string) => boolean }).hasErrorLabel("TransientTransactionError")) ||
                        ("code" in error && (error as { code: number }).code === 112));

                if (isTransient && attempt < MAX_RETRIES - 1) {
                    await new Promise((resolve) => setTimeout(resolve, 30 * (attempt + 1)));
                    continue;
                }

                if (
                    typeof error === "object" &&
                    error !== null &&
                    "code" in error &&
                    (error as { code: number }).code === 11000
                ) {
                    throw new CommunityActivityRegistrationError(
                        "ALREADY_REGISTERED",
                        "You are already registered for this community activity"
                    );
                }

                throw error;
            } finally {
                await session.endSession();
            }
        }

        throw lastError;
    }

    async isUserRegistered(issueId: string, userId: string): Promise<boolean> {
        if (!Types.ObjectId.isValid(issueId) || !Types.ObjectId.isValid(userId)) {
            return false;
        }
        const reg = await CommunityActivityRegistrationModel.findOne({
            issueId: new Types.ObjectId(issueId),
            userId: new Types.ObjectId(userId),
        }).lean();
        return Boolean(reg);
    }

    async getRegistrationCount(issueId: string): Promise<number> {
        if (!Types.ObjectId.isValid(issueId)) {
            return 0;
        }
        return CommunityActivityRegistrationModel.countDocuments({
            issueId: new Types.ObjectId(issueId),
        });
    }

    async findByIssueAndUser(
        issueId: string,
        userId: string
    ): Promise<CommunityActivityRegistration | null> {
        if (!Types.ObjectId.isValid(issueId) || !Types.ObjectId.isValid(userId)) {
            return null;
        }
        const reg = await CommunityActivityRegistrationModel.findOne({
            issueId: new Types.ObjectId(issueId),
            userId: new Types.ObjectId(userId),
        });
        return reg ? CommunityActivityRegistrationMapper.toEntity(reg) : null;
    }
}
