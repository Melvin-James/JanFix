import { Types } from "mongoose";
import { HttpStatusCode } from "../../../shared/enums/HttpStatusCode.ts";
import ApiError from "../../../shared/utils/apiError.ts";
import { IssueStatus } from "../../../domain/enums/IssueStatus.ts";
import { ProposalFundingType } from "../../../domain/enums/ProposalFundingType.ts";
import { ProposalStatus } from "../../../domain/enums/ProposalStatus.ts";
import type { IProviderWalletRepository } from "../../../domain/interface/IProviderWalletRepository.ts";
import { IssueModel } from "../../../infrastructure/models/IssueModel.ts";
import { ProposalModel } from "../../../infrastructure/models/ProposalModel.ts";
import { ProviderWalletTransactionModel } from "../../../infrastructure/models/ProviderWalletTransactionModel.ts";
import {
    computeProjectReleaseState,
    reconcileProviderWallet,
    toSafeIntPaise,
} from "../../../shared/utils/financialReporting.ts";
import type { ProviderRevenueOverviewDTO } from "../../dto/provider/ProviderRevenueDTO.ts";

export class GetProviderRevenueOverviewUseCase {
    constructor(private readonly _walletRepository: IProviderWalletRepository) {}

    async execute(providerUserId: string): Promise<ProviderRevenueOverviewDTO> {
        if (!Types.ObjectId.isValid(providerUserId)) {
            throw new ApiError(HttpStatusCode.UNAUTHORIZED, "Invalid provider user ID.");
        }

        const providerObjId = new Types.ObjectId(providerUserId);

        const [wallet, walletTotals, selectedProposals, issueTxGroups] = await Promise.all([
            this._walletRepository.getOrCreateWallet(providerUserId),
            this._walletRepository.getProviderWalletTotalsSummary
                ? this._walletRepository.getProviderWalletTotalsSummary(providerUserId)
                : Promise.resolve({
                    completedCreditsPaise: 0,
                    completedDebitsPaise: 0,
                    operationalSupportCreditedPaise: 0,
                    completionReleaseCreditedPaise: 0,
                    completedTransactionsCount: 0,
                }),
            ProposalModel.find({
                providerId: providerObjId,
                status: ProposalStatus.SELECTED,
            })
                .select("_id issueId fundingType totalBudgetPaise submittedAt")
                .lean(),
            ProviderWalletTransactionModel.aggregate<{
                _id: { issueId: Types.ObjectId; type: "OPERATIONAL_SUPPORT" | "COMPLETION_RELEASE" };
                totalPaise: number;
            }>([
                {
                    $match: {
                        providerUserId: providerObjId,
                        status: "COMPLETED",
                        direction: "CREDIT",
                    },
                },
                {
                    $group: {
                        _id: { issueId: "$issueId", type: "$type" },
                        totalPaise: { $sum: "$amountPaise" },
                    },
                },
            ]),
        ]);

        const reconciliation = reconcileProviderWallet({
            storedBalancePaise: wallet.balancePaise,
            storedTotalCreditedPaise: wallet.totalCreditedPaise,
            completedCreditsPaise: walletTotals.completedCreditsPaise,
            completedDebitsPaise: walletTotals.completedDebitsPaise,
        });

        const txByIssue = new Map<string, { opPaise: number; compPaise: number }>();
        for (const row of issueTxGroups) {
            const iid = row._id.issueId.toString();
            const curr = txByIssue.get(iid) ?? { opPaise: 0, compPaise: 0 };
            if (row._id.type === "OPERATIONAL_SUPPORT") {
                curr.opPaise += toSafeIntPaise(row.totalPaise);
            } else if (row._id.type === "COMPLETION_RELEASE") {
                curr.compPaise += toSafeIntPaise(row.totalPaise);
            }
            txByIssue.set(iid, curr);
        }

        const issueObjectIds = selectedProposals.map((p) => p.issueId);
        const issueDocs =
            issueObjectIds.length > 0
                ? await IssueModel.find({
                    _id: { $in: issueObjectIds },
                })
                    .select("title status fundingSnapshot executionDetails.completionStatus")
                    .lean()
                : [];

        const issueMap = new Map(issueDocs.map((doc) => [doc._id.toString(), doc]));

        let communitySelectedCount = 0;
        let ngoOwnFundedCount = 0;
        let activeProjectsCount = 0;
        let completedProjectsCount = 0;
        let totalSelectedCommunityBudgetPaise = 0;
        let activeCommunityBudgetPaise = 0;
        let completedCommunityEarningsPaise = 0;

        let expectedOperationalSupportPaise = 0;
        let expectedCompletionReleasePaise = 0;
        let remainingEligiblePaise = 0;
        let awaitingCompletionApprovalPaise = 0;
        let pendingExecutionCompletionPaise = 0;
        let notYetEligiblePaise = 0;
        let totalRemainingCommunityAllocationPaise = 0;
        let anomalyCount = 0;
        const anomalyWarnings: string[] = [...reconciliation.warnings];

        for (const prop of selectedProposals) {
            const issue = issueMap.get(prop.issueId.toString());
            if (!issue) continue;

            const isTerminal =
                issue.status === IssueStatus.RESOLVED ||
                issue.status === IssueStatus.COMPLETED;
            if (isTerminal) completedProjectsCount += 1;
            else activeProjectsCount += 1;

            const fundingType =
                issue.fundingSnapshot?.fundingType ?? prop.fundingType;
            if (fundingType !== ProposalFundingType.COMMUNITY_FUNDING) {
                ngoOwnFundedCount += 1;
                continue;
            }

            communitySelectedCount += 1;
            const snapshotBudget = toSafeIntPaise(
                issue.fundingSnapshot?.providerBudgetPaise ?? prop.totalBudgetPaise
            );
            totalSelectedCommunityBudgetPaise += snapshotBudget;
            if (!isTerminal) {
                activeCommunityBudgetPaise += snapshotBudget;
            }

            const txSums = txByIssue.get(issue._id.toString()) ?? { opPaise: 0, compPaise: 0 };
            const calc = computeProjectReleaseState({
                status: issue.status,
                completionStatus: issue.executionDetails?.completionStatus,
                fundingSnapshot: issue.fundingSnapshot as never,
                completedOperationalPaise: txSums.opPaise,
                completedCompletionPaise: txSums.compPaise,
            });

            if (isTerminal) {
                completedCommunityEarningsPaise += calc.totalCreditedPaise;
            }

            expectedOperationalSupportPaise += calc.expectedOperationalReleasePaise;
            expectedCompletionReleasePaise += calc.expectedCompletionReleasePaise;
            remainingEligiblePaise += calc.remainingEligiblePaise;
            awaitingCompletionApprovalPaise += calc.awaitingCompletionApprovalPaise;
            pendingExecutionCompletionPaise += calc.pendingExecutionCompletionPaise;
            notYetEligiblePaise += calc.notYetEligiblePaise;
            totalRemainingCommunityAllocationPaise += calc.remainingTotalPaise;

            if (calc.reconciliationWarnings.length > 0) {
                anomalyCount += 1;
                for (const warning of calc.reconciliationWarnings) {
                    anomalyWarnings.push(`${issue.title}: ${warning}`);
                }
            }
        }

        return {
            providerUserId,
            wallet: {
                id: wallet.id,
                balancePaise: wallet.balancePaise,
                totalCreditedPaise: wallet.totalCreditedPaise,
            },
            reconciliation,
            credited: {
                operationalSupportPaise: walletTotals.operationalSupportCreditedPaise,
                completionReleasePaise: walletTotals.completionReleaseCreditedPaise,
                totalCreditedPaise: walletTotals.completedCreditsPaise,
                completedTransactionsCount: walletTotals.completedTransactionsCount,
            },
            projects: {
                totalSelectedCount: communitySelectedCount + ngoOwnFundedCount,
                communitySelectedCount,
                ngoOwnFundedCount,
                activeProjectsCount,
                completedProjectsCount,
                totalSelectedCommunityBudgetPaise,
                activeCommunityBudgetPaise,
                completedCommunityEarningsPaise,
            },
            expectedReleases: {
                expectedOperationalSupportPaise,
                expectedCompletionReleasePaise,
                remainingEligiblePaise,
                awaitingCompletionApprovalPaise,
                pendingExecutionCompletionPaise,
                notYetEligiblePaise,
                totalRemainingCommunityAllocationPaise,
                anomalyCount,
            },
            anomalyWarnings,
            currency: "inr",
        };
    }
}
