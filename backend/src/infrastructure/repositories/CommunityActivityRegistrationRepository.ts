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
import { IssueMapper } from "../mappers/IssueMapper.ts";
import { ProposalMapper } from "../mappers/ProposalMapper.ts";
import { AccountStatus } from "../../domain/enums/AccountStatus.ts";
import { ExecutionStatus } from "../../domain/enums/ExecutionStatus.ts";
import { IssueStatus } from "../../domain/enums/IssueStatus.ts";
import { ProposalFundingType } from "../../domain/enums/ProposalFundingType.ts";
import { Role } from "../../domain/enums/Role.ts";
import {
    COMMUNITY_ACTIVITY_REGISTRATION_ELIGIBLE_STATUSES,
    evaluateCommunityActivityRegistrationEligibility,
} from "../../domain/policies/communityActivityRegistrationPolicy.ts";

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
                // 1. Validate user exists and is an active citizen participant within transaction
                const user = await UserModel.findById(userObjectId).session(session);
                if (!user) {
                    throw new CommunityActivityRegistrationError("USER_NOT_FOUND", "Authenticated user not found");
                }

                if (
                    user.accountStatus === AccountStatus.BLOCKED ||
                    user.roles?.includes(Role.ADMIN) ||
                    !user.roles?.includes(Role.USER)
                ) {
                    throw new CommunityActivityRegistrationError(
                        "USER_NOT_ELIGIBLE",
                        "Only active citizen accounts are permitted to register for community activities"
                    );
                }

                // 2. Validate issue exists within transaction
                const issue = await IssueModel.findById(issueObjectId).session(session);
                if (!issue) {
                    throw new CommunityActivityRegistrationError("ISSUE_NOT_FOUND", "Civic issue not found");
                }

                // 3. Load selected proposal (if present) and evaluate authoritative registration eligibility
                const proposal = issue.selectedProposalId
                    ? await ProposalModel.findById(issue.selectedProposalId).session(session)
                    : null;

                const issueEntity = IssueMapper.toEntity(issue);
                const proposalEntity = proposal ? ProposalMapper.toEntity(proposal) : null;

                const eligibility = evaluateCommunityActivityRegistrationEligibility({
                    issue: issueEntity,
                    proposal: proposalEntity,
                });

                if (!eligibility.eligible) {
                    throw new CommunityActivityRegistrationError(
                        eligibility.reason,
                        eligibility.message
                    );
                }

                const { expectedParticipants, fundingType } = eligibility;

                // 4. Check if user is already registered (fast check within session)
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

                // 5. Atomic capacity & lifecycle reservation on Issue
                // Guards against concurrent capacity exhaustion and concurrent lifecycle transitions
                // (e.g., -> PLANNED for community-funded, or -> WORK_STARTED / RESOLVED for own-funded).
                const atomicAndConditions: Record<string, unknown>[] = [
                    {
                        $or: [
                            { communityParticipantCount: { $lt: expectedParticipants } },
                            { communityParticipantCount: { $exists: false } },
                        ],
                    },
                ];

                if (fundingType === ProposalFundingType.NGO_OWN_FUNDING) {
                    atomicAndConditions.push(
                        { status: IssueStatus.PLANNED },
                        { "permissionReview.status": "APPROVED" },
                        {
                            $or: [
                                { "fundingSnapshot.fundingType": ProposalFundingType.NGO_OWN_FUNDING },
                                { "fundingSnapshot.fundingType": { $exists: false } },
                                { "fundingSnapshot.fundingType": null },
                            ],
                        },
                        {
                            $or: [
                                { "executionDetails.actualStartedAt": { $exists: false } },
                                { "executionDetails.actualStartedAt": null },
                            ],
                        },
                        { "executionDetails.executionStatus": { $ne: ExecutionStatus.ONGOING } },
                        {
                            $or: [
                                { "executionDetails.completionSubmittedAt": { $exists: false } },
                                { "executionDetails.completionSubmittedAt": null },
                            ],
                        },
                        {
                            $or: [
                                { "executionDetails.completionStatus": { $exists: false } },
                                { "executionDetails.completionStatus": null },
                            ],
                        },
                        { "executionDetails.scheduleHistory.eventType": { $ne: "WORK_STARTED" } }
                    );
                } else {
                    atomicAndConditions.push(
                        { status: { $in: [...COMMUNITY_ACTIVITY_REGISTRATION_ELIGIBLE_STATUSES] } },
                        {
                            $or: [
                                { permissionReview: { $exists: false } },
                                { permissionReview: null },
                                { "permissionReview.status": "APPROVED" },
                            ],
                        }
                    );
                }

                const updatedIssue = await IssueModel.findOneAndUpdate(
                    {
                        _id: issueObjectId,
                        isCommunityIssue: true,
                        selectedProposalId: proposal!._id,
                        $and: atomicAndConditions,
                    },
                    {
                        $inc: { communityParticipantCount: 1 },
                    },
                    { session, returnDocument: "after" }
                );

                if (!updatedIssue) {
                    const latestIssue = await IssueModel.findById(issueObjectId).session(session);
                    if (!latestIssue) {
                        throw new CommunityActivityRegistrationError("ISSUE_NOT_FOUND", "Civic issue not found");
                    }
                    const latestProposal = latestIssue.selectedProposalId
                        ? await ProposalModel.findById(latestIssue.selectedProposalId).session(session)
                        : null;
                    const latestEligibility = evaluateCommunityActivityRegistrationEligibility({
                        issue: IssueMapper.toEntity(latestIssue),
                        proposal: latestProposal ? ProposalMapper.toEntity(latestProposal) : null,
                    });
                    if (!latestEligibility.eligible) {
                        throw new CommunityActivityRegistrationError(
                            latestEligibility.reason,
                            latestEligibility.message
                        );
                    }
                    throw new CommunityActivityRegistrationError(
                        "CAPACITY_FULL",
                        "Community activity participant capacity has been reached"
                    );
                }

                // 6. Create registration document within session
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

                // 7. Persist user's phone number within session
                if (normalizedPhoneNumber) {
                    await UserModel.findByIdAndUpdate(
                        userObjectId,
                        { $set: { phoneNumber: normalizedPhoneNumber } },
                        { session }
                    );
                }

                // 8. Commit transaction
                await session.commitTransaction();

                const currentParticipantCount = updatedIssue.communityParticipantCount;
                const remainingSlots = Math.max(0, expectedParticipants - currentParticipantCount);

                return {
                    registration: CommunityActivityRegistrationMapper.toEntity(regDoc),
                    participantCount: currentParticipantCount,
                    maxCapacity: expectedParticipants,
                    remainingSlots,
                    requiresCommunityChat: Boolean(proposal?.ngoDetails?.requiresCommunityChat),
                    issueStatus: updatedIssue.status,
                    ...(fundingType !== undefined ? { fundingType } : {}),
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
