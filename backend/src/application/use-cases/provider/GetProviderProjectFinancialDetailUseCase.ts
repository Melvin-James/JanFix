import { Types } from "mongoose";
import { HttpStatusCode } from "../../../shared/enums/HttpStatusCode.ts";
import ApiError from "../../../shared/utils/apiError.ts";
import { ProposalFundingType } from "../../../domain/enums/ProposalFundingType.ts";
import { ProposalStatus } from "../../../domain/enums/ProposalStatus.ts";
import { IssueModel } from "../../../infrastructure/models/IssueModel.ts";
import { ProposalModel } from "../../../infrastructure/models/ProposalModel.ts";
import { ProviderWalletTransactionModel } from "../../../infrastructure/models/ProviderWalletTransactionModel.ts";
import {
    computeProjectReleaseState,
    toSafeIntPaise,
} from "../../../shared/utils/financialReporting.ts";
import type { ProviderProjectFinancialDetailDTO } from "../../dto/provider/ProviderRevenueDTO.ts";

export class GetProviderProjectFinancialDetailUseCase {
    async execute(
        issueId: string,
        providerUserId: string
    ): Promise<ProviderProjectFinancialDetailDTO> {
        if (!Types.ObjectId.isValid(issueId)) {
            throw new ApiError(HttpStatusCode.BAD_REQUEST, "Invalid issue ID.");
        }
        if (!Types.ObjectId.isValid(providerUserId)) {
            throw new ApiError(HttpStatusCode.UNAUTHORIZED, "Invalid provider user ID.");
        }

        const issue = await IssueModel.findById(issueId)
            .populate("category", "name")
            .lean();
        if (!issue) {
            throw new ApiError(HttpStatusCode.NOT_FOUND, "Issue not found.");
        }

        const selectedProposal = issue.selectedProposalId
            ? await ProposalModel.findOne({
                _id: issue.selectedProposalId,
                issueId: issue._id,
                providerId: new Types.ObjectId(providerUserId),
                status: ProposalStatus.SELECTED,
            }).lean()
            : null;

        if (!selectedProposal) {
            throw new ApiError(
                HttpStatusCode.FORBIDDEN,
                "Only the selected service provider can inspect this project's financials."
            );
        }

        const txs = await ProviderWalletTransactionModel.find({
            issueId: issue._id,
            providerUserId: new Types.ObjectId(providerUserId),
        })
            .sort({ createdAt: 1, _id: 1 })
            .populate("releasedBy", "fullName")
            .lean();

        let completedOpPaise = 0;
        let completedCompPaise = 0;
        const releaseTransactions: ProviderProjectFinancialDetailDTO["releaseTransactions"] = [];

        for (const tx of txs) {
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

            if (tx.status === "COMPLETED" && tx.direction === "CREDIT") {
                if (tx.type === "OPERATIONAL_SUPPORT") {
                    completedOpPaise += toSafeIntPaise(tx.amountPaise);
                } else if (tx.type === "COMPLETION_RELEASE") {
                    completedCompPaise += toSafeIntPaise(tx.amountPaise);
                }
            }

            releaseTransactions.push({
                id: tx._id.toString(),
                type: tx.type,
                direction: tx.direction,
                status: tx.status,
                amountPaise: toSafeIntPaise(tx.amountPaise),
                description: tx.description,
                releasedById,
                releasedByName,
                createdAt: tx.createdAt.toISOString(),
            });
        }

        const snapshot = issue.fundingSnapshot;
        const fundingType = snapshot?.fundingType ?? selectedProposal.fundingType;
        const isCommunity = fundingType === ProposalFundingType.COMMUNITY_FUNDING;

        const calc = computeProjectReleaseState({
            status: issue.status,
            completionStatus: issue.executionDetails?.completionStatus,
            fundingSnapshot: snapshot as never,
            completedOperationalPaise: completedOpPaise,
            completedCompletionPaise: completedCompPaise,
        });

        const selectedAtDate =
            snapshot?.selectedAt ?? issue.proposalSelectedAt ?? issue.createdAt;
        const catName = (issue.category as unknown as { name?: string })?.name;

        return {
            issueId: issue._id.toString(),
            proposalId: selectedProposal._id.toString(),
            title: issue.title,
            categoryName: catName,
            locationSummary: issue.location?.city || issue.location?.address,
            status: issue.status,
            executionStatus: issue.executionDetails?.executionStatus,
            completionStatus: issue.executionDetails?.completionStatus,
            fundingType,
            selectedAt: selectedAtDate.toISOString(),
            selectedBudgetPaise: isCommunity
                ? toSafeIntPaise(snapshot?.providerBudgetPaise ?? selectedProposal.totalBudgetPaise)
                : 0,
            operationalSupportAllocatedPaise: calc.operationalSupportAllocatedPaise,
            completionReleaseAllocatedPaise: calc.completionReleaseAllocatedPaise,
            operationalSupportCreditedPaise: calc.operationalSupportCreditedPaise,
            completionReleaseCreditedPaise: calc.completionReleaseCreditedPaise,
            totalCreditedPaise: calc.totalCreditedPaise,
            remainingExpectedPaise: calc.remainingTotalPaise,
            remainingEligiblePaise: calc.remainingEligiblePaise,
            awaitingCompletionApprovalPaise: calc.awaitingCompletionApprovalPaise,
            notYetEligiblePaise: calc.notYetEligiblePaise,
            operationalStage: calc.operationalStage,
            completionStage: calc.completionStage,
            hasReconciliationAnomaly: calc.reconciliationWarnings.length > 0,
            reconciliationWarnings: calc.reconciliationWarnings,
            fundingSnapshot: {
                fundingType,
                providerBudgetPaise: toSafeIntPaise(snapshot?.providerBudgetPaise),
                platformFeeRatePercent: snapshot?.platformFeeRatePercent ?? 0,
                platformFeePaise: toSafeIntPaise(snapshot?.platformFeePaise),
                fundingTargetPaise: toSafeIntPaise(snapshot?.fundingTargetPaise),
                amountRaisedPaise: toSafeIntPaise(snapshot?.amountRaisedPaise),
                operationalSupportPercent: snapshot?.operationalSupportPercent ?? 0,
                finalReleasePercent: snapshot?.finalReleasePercent ?? 0,
                operationalSupportPaise: toSafeIntPaise(snapshot?.operationalSupportPaise),
                finalReleasePaise: toSafeIntPaise(snapshot?.finalReleasePaise),
                operationalSupportReleasedAt: snapshot?.operationalSupportReleasedAt?.toISOString(),
                finalReleaseCreditedAt: snapshot?.finalReleaseCreditedAt?.toISOString(),
                selectedAt: selectedAtDate.toISOString(),
            },
            selectedProposal: {
                id: selectedProposal._id.toString(),
                estimatedTeamSize: selectedProposal.estimatedTeamSize,
                estimatedDurationHours: selectedProposal.estimatedDurationHours,
                totalBudgetPaise: toSafeIntPaise(selectedProposal.totalBudgetPaise),
                budgetItems: (selectedProposal.budgetItems ?? []).map((b) => ({
                    id: (b as { _id?: Types.ObjectId })._id?.toString(),
                    heading: b.heading,
                    amountPaise: toSafeIntPaise(b.amountPaise),
                })),
                submittedAt: selectedProposal.submittedAt.toISOString(),
            },
            releaseTransactions,
        };
    }
}
