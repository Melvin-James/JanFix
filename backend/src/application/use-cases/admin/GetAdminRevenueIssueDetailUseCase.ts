import { Types } from "mongoose";
import { HttpStatusCode } from "../../../shared/enums/HttpStatusCode.ts";
import ApiError from "../../../shared/utils/apiError.ts";
import { DonationStatus } from "../../../domain/enums/DonationStatus.ts";
import { ProposalFundingType } from "../../../domain/enums/ProposalFundingType.ts";
import { IssueModel } from "../../../infrastructure/models/IssueModel.ts";
import { ProposalModel } from "../../../infrastructure/models/ProposalModel.ts";
import { UserModel } from "../../../infrastructure/models/UserModel.ts";
import { DonationModel } from "../../../infrastructure/models/DonationModel.ts";
import { JanFixFundsTransactionModel } from "../../../infrastructure/models/JanFixFundsTransactionModel.ts";
import { ProviderWalletTransactionModel } from "../../../infrastructure/models/ProviderWalletTransactionModel.ts";
import {
    classifyIssueFeeRecognition,
    computeProjectReleaseState,
    resolveIssueRecognitionDate,
    toSafeIntPaise,
} from "../../../shared/utils/financialReporting.ts";
import type { AdminRevenueIssueDetailDTO } from "../../dto/admin/AdminRevenueDTO.ts";

export class GetAdminRevenueIssueDetailUseCase {
    async execute(issueId: string): Promise<AdminRevenueIssueDetailDTO> {
        if (!Types.ObjectId.isValid(issueId)) {
            throw new ApiError(HttpStatusCode.BAD_REQUEST, "Invalid issue ID.");
        }

        const issueObjId = new Types.ObjectId(issueId);
        const issue = await IssueModel.findById(issueObjId)
            .populate("category", "name")
            .lean();
        if (!issue) {
            throw new ApiError(HttpStatusCode.NOT_FOUND, "Issue not found.");
        }

        const [selectedProposal, donationAgg, reversalAgg, walletTxs] = await Promise.all([
            issue.selectedProposalId
                ? ProposalModel.findById(issue.selectedProposalId)
                    .select("providerId providerType fundingType submittedAt")
                    .lean()
                : Promise.resolve(null),
            DonationModel.aggregate<{
                _id: null;
                count: number;
                totalPaise: number;
            }>([
                {
                    $match: {
                        issueId: issueObjId,
                        status: DonationStatus.SUCCEEDED,
                    },
                },
                {
                    $group: {
                        _id: null,
                        count: { $sum: 1 },
                        totalPaise: { $sum: "$amountPaise" },
                    },
                },
            ]),
            JanFixFundsTransactionModel.aggregate<{
                _id: null;
                totalPaise: number;
            }>([
                {
                    $match: {
                        issueId: issueObjId,
                        type: "CONTRIBUTION_REVERSAL",
                        status: "POSTED",
                    },
                },
                {
                    $group: {
                        _id: null,
                        totalPaise: { $sum: "$amountPaise" },
                    },
                },
            ]),
            ProviderWalletTransactionModel.find({ issueId: issueObjId })
                .sort({ createdAt: 1, _id: 1 })
                .populate("releasedBy", "fullName")
                .lean(),
        ]);

        const providerUser = selectedProposal?.providerId
            ? await UserModel.findById(selectedProposal.providerId)
                .select("fullName providerProfile.identity")
                .lean()
            : null;

        let completedOp = 0;
        let completedComp = 0;
        const mappedTxs: AdminRevenueIssueDetailDTO["walletReleases"]["transactions"] = [];

        for (const tx of walletTxs) {
            const adminPop = tx.releasedBy as unknown as
                | { _id?: Types.ObjectId; fullName?: string }
                | Types.ObjectId;
            const releasedById =
                adminPop && typeof adminPop === "object" && "_id" in adminPop && adminPop._id
                    ? adminPop._id.toString()
                    : tx.releasedBy.toString();
            const releasedByName =
                adminPop && typeof adminPop === "object" && "fullName" in adminPop && adminPop.fullName
                    ? adminPop.fullName
                    : "JanFix Admin";

            const amt = toSafeIntPaise(tx.amountPaise);
            if (tx.status === "COMPLETED" && tx.direction === "CREDIT") {
                if (tx.type === "OPERATIONAL_SUPPORT") completedOp += amt;
                if (tx.type === "COMPLETION_RELEASE") completedComp += amt;
            }

            mappedTxs.push({
                id: tx._id.toString(),
                type: tx.type,
                amountPaise: amt,
                status: tx.status,
                description: tx.description,
                releasedById,
                releasedByName,
                createdAt: tx.createdAt.toISOString(),
            });
        }

        const snapshot = issue.fundingSnapshot;
        const fundingType =
            snapshot?.fundingType ??
            selectedProposal?.fundingType ??
            ProposalFundingType.NGO_OWN_FUNDING;
        const isCommunity = fundingType === ProposalFundingType.COMMUNITY_FUNDING;

        const feeRecognitionStatus = classifyIssueFeeRecognition(issue.status, fundingType);
        const { date: recDate, usedFallback } = resolveIssueRecognitionDate({
            recognitionStatus: feeRecognitionStatus,
            goalReachedAt: issue.goalReachedAt,
            selectedAt: snapshot?.selectedAt,
            createdAt: issue.createdAt,
        });

        const releaseState = computeProjectReleaseState({
            status: issue.status,
            completionStatus: issue.executionDetails?.completionStatus,
            fundingSnapshot: snapshot as never,
            completedOperationalPaise: completedOp,
            completedCompletionPaise: completedComp,
        });

        const successfulDonationsCount = donationAgg[0]?.count ?? 0;
        const successfulDonationsTotalPaise = toSafeIntPaise(donationAgg[0]?.totalPaise);
        const recordedContributionReversalsPaise = toSafeIntPaise(reversalAgg[0]?.totalPaise);
        const snapshotRaisedPaise = toSafeIntPaise(snapshot?.amountRaisedPaise);

        const warnings = [...releaseState.reconciliationWarnings];
        if (isCommunity && successfulDonationsTotalPaise !== snapshotRaisedPaise) {
            warnings.push(
                `Authoritative SUCCEEDED donation sum (${successfulDonationsTotalPaise} paise) differs from cached snapshot amountRaisedPaise (${snapshotRaisedPaise} paise).`
            );
        }

        const catName = (issue.category as unknown as { name?: string })?.name;
        const providerDisplayName =
            providerUser?.providerProfile?.identity?.providerName ||
            providerUser?.fullName ||
            "Service Provider";

        return {
            issueId: issue._id.toString(),
            title: issue.title,
            description: issue.description,
            categoryName: catName,
            locationSummary: issue.location?.city || issue.location?.address,
            status: issue.status,
            fundingType,
            selectedProposalId: issue.selectedProposalId?.toString() ?? "",
            ...(selectedProposal?.providerId
                ? {
                    selectedProvider: {
                        id: selectedProposal.providerId.toString(),
                        displayName: providerDisplayName,
                        providerType:
                            providerUser?.providerProfile?.identity?.providerType ||
                            selectedProposal.providerType,
                    },
                }
                : {}),
            providerBudgetPaise: isCommunity ? toSafeIntPaise(snapshot?.providerBudgetPaise) : 0,
            platformFeeRatePercent: isCommunity ? snapshot?.platformFeeRatePercent ?? 5 : 0,
            platformFeePaise: isCommunity ? toSafeIntPaise(snapshot?.platformFeePaise) : 0,
            fundingTargetPaise: isCommunity ? toSafeIntPaise(snapshot?.fundingTargetPaise) : 0,
            amountRaisedPaise: isCommunity ? snapshotRaisedPaise : 0,
            feeRecognitionStatus,
            recognitionDate: recDate?.toISOString(),
            usedFallbackDate: usedFallback,
            reversalStatus: "NONE",
            recordedFeeReversalPaise: 0,
            fundingSnapshot: {
                operationalSupportPercent: snapshot?.operationalSupportPercent ?? 0,
                finalReleasePercent: snapshot?.finalReleasePercent ?? 0,
                operationalSupportPaise: toSafeIntPaise(snapshot?.operationalSupportPaise),
                finalReleasePaise: toSafeIntPaise(snapshot?.finalReleasePaise),
                operationalSupportReleasedAt: snapshot?.operationalSupportReleasedAt?.toISOString(),
                finalReleaseCreditedAt: snapshot?.finalReleaseCreditedAt?.toISOString(),
                selectedAt: (snapshot?.selectedAt ?? issue.createdAt).toISOString(),
            },
            contributions: {
                successfulDonationsCount,
                successfulDonationsTotalPaise,
                recordedContributionReversalsPaise,
                pendingOrFailedExcludedNote:
                    "Counts only verified SUCCEEDED donations; PENDING, PROCESSING, FAILED, and CANCELED intents are excluded.",
            },
            walletReleases: {
                operationalSupportCreditedPaise: releaseState.operationalSupportCreditedPaise,
                completionReleaseCreditedPaise: releaseState.completionReleaseCreditedPaise,
                totalCreditedPaise: releaseState.totalCreditedPaise,
                remainingAllocationPaise: releaseState.remainingTotalPaise,
                transactions: mappedTxs,
            },
            reconciliationWarnings: warnings,
        };
    }
}
