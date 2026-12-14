import { Types } from "mongoose";
import { HttpStatusCode } from "../../../shared/enums/HttpStatusCode.ts";
import ApiError from "../../../shared/utils/apiError.ts";
import { ProposalFundingType } from "../../../domain/enums/ProposalFundingType.ts";
import { ProposalStatus } from "../../../domain/enums/ProposalStatus.ts";
import type { IProviderWalletRepository } from "../../../domain/interface/IProviderWalletRepository.ts";
import { UserModel } from "../../../infrastructure/models/UserModel.ts";
import { ProposalModel } from "../../../infrastructure/models/ProposalModel.ts";
import { IssueModel } from "../../../infrastructure/models/IssueModel.ts";
import { ProviderWalletModel } from "../../../infrastructure/models/ProviderWalletModel.ts";
import { ProviderWalletTransactionModel } from "../../../infrastructure/models/ProviderWalletTransactionModel.ts";
import {
    computeProjectReleaseState,
    reconcileProviderWallet,
    toSafeIntPaise,
} from "../../../shared/utils/financialReporting.ts";
import type { AdminProviderFinanceDetailDTO } from "../../dto/admin/AdminRevenueDTO.ts";

export class GetAdminProviderFinanceDetailUseCase {
    constructor(private readonly _walletRepository: IProviderWalletRepository) {}

    async execute(providerUserId: string): Promise<AdminProviderFinanceDetailDTO> {
        if (!Types.ObjectId.isValid(providerUserId)) {
            throw new ApiError(HttpStatusCode.BAD_REQUEST, "Invalid provider user ID.");
        }

        const providerObjId = new Types.ObjectId(providerUserId);
        const providerUser = await UserModel.findById(providerObjId)
            .select("fullName providerProfile.identity")
            .lean();
        if (!providerUser) {
            throw new ApiError(HttpStatusCode.NOT_FOUND, "Provider user not found.");
        }

        const [walletDoc, walletTotals, selectedProposals, issueTxGroups, recentTxDocs] =
            await Promise.all([
                ProviderWalletModel.findOne({ providerUserId: providerObjId }).lean(),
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
                    .select("_id issueId fundingType totalBudgetPaise")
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
                ProviderWalletTransactionModel.find({ providerUserId: providerObjId })
                    .sort({ createdAt: -1, _id: -1 })
                    .limit(25)
                    .populate("issueId", "title")
                    .lean(),
            ]);

        const txByIssue = new Map<string, { op: number; comp: number }>();
        for (const row of issueTxGroups) {
            const iid = row._id.issueId.toString();
            const curr = txByIssue.get(iid) ?? { op: 0, comp: 0 };
            if (row._id.type === "OPERATIONAL_SUPPORT") curr.op += toSafeIntPaise(row.totalPaise);
            if (row._id.type === "COMPLETION_RELEASE") curr.comp += toSafeIntPaise(row.totalPaise);
            txByIssue.set(iid, curr);
        }

        const issueIds = selectedProposals.map((p) => p.issueId);
        const issueDocs =
            issueIds.length > 0
                ? await IssueModel.find({ _id: { $in: issueIds } })
                    .select("title status fundingSnapshot executionDetails.completionStatus")
                    .lean()
                : [];
        const issueMap = new Map(issueDocs.map((d) => [d._id.toString(), d]));

        let communityProjectCount = 0;
        let ngoOwnFundedProjectCount = 0;
        let totalSelectedCommunityBudgetPaise = 0;
        let expectedRemainingReleasesPaise = 0;
        let hasMissingCreditAnomaly = false;

        const projects: AdminProviderFinanceDetailDTO["projects"] = [];
        const allWarnings: string[] = [];

        for (const prop of selectedProposals) {
            const issue = issueMap.get(prop.issueId.toString());
            if (!issue) continue;

            const fundingType = issue.fundingSnapshot?.fundingType ?? prop.fundingType;
            const isCommunity = fundingType === ProposalFundingType.COMMUNITY_FUNDING;
            const issueTx = txByIssue.get(issue._id.toString()) ?? { op: 0, comp: 0 };
            const calc = computeProjectReleaseState({
                status: issue.status,
                completionStatus: issue.executionDetails?.completionStatus,
                fundingSnapshot: issue.fundingSnapshot as never,
                completedOperationalPaise: issueTx.op,
                completedCompletionPaise: issueTx.comp,
            });

            if (isCommunity) {
                communityProjectCount += 1;
                const budget = toSafeIntPaise(
                    issue.fundingSnapshot?.providerBudgetPaise ?? prop.totalBudgetPaise
                );
                totalSelectedCommunityBudgetPaise += budget;
                expectedRemainingReleasesPaise += calc.remainingTotalPaise;
                if (calc.reconciliationWarnings.length > 0) {
                    hasMissingCreditAnomaly = true;
                    allWarnings.push(...calc.reconciliationWarnings);
                }
                projects.push({
                    issueId: issue._id.toString(),
                    title: issue.title,
                    status: issue.status,
                    fundingType,
                    providerBudgetPaise: budget,
                    operationalSupportCreditedPaise: calc.operationalSupportCreditedPaise,
                    completionReleaseCreditedPaise: calc.completionReleaseCreditedPaise,
                    remainingExpectedPaise: calc.remainingTotalPaise,
                    hasAnomaly: calc.reconciliationWarnings.length > 0,
                });
            } else {
                ngoOwnFundedProjectCount += 1;
                projects.push({
                    issueId: issue._id.toString(),
                    title: issue.title,
                    status: issue.status,
                    fundingType,
                    providerBudgetPaise: 0,
                    operationalSupportCreditedPaise: 0,
                    completionReleaseCreditedPaise: 0,
                    remainingExpectedPaise: 0,
                    hasAnomaly: false,
                });
            }
        }

        const reconciliation = reconcileProviderWallet({
            storedBalancePaise: walletDoc?.balancePaise ?? 0,
            storedTotalCreditedPaise: walletDoc?.totalCreditedPaise ?? 0,
            completedCreditsPaise: walletTotals.completedCreditsPaise,
            completedDebitsPaise: walletTotals.completedDebitsPaise,
        });

        const providerName =
            providerUser.providerProfile?.identity?.providerName ||
            providerUser.fullName ||
            "Service Provider";

        return {
            provider: {
                providerUserId,
                providerName,
                fullName: providerUser.fullName,
                providerType: providerUser.providerProfile?.identity?.providerType,
                selectedProjectCount: communityProjectCount + ngoOwnFundedProjectCount,
                communityProjectCount,
                ngoOwnFundedProjectCount,
                totalSelectedCommunityBudgetPaise,
                operationalSupportCreditedPaise: walletTotals.operationalSupportCreditedPaise,
                completionReleasesCreditedPaise: walletTotals.completionReleaseCreditedPaise,
                totalWalletCreditsPaise: walletTotals.completedCreditsPaise,
                expectedRemainingReleasesPaise,
                currentWalletBalancePaise: walletDoc?.balancePaise ?? 0,
                expectedWalletBalancePaise: reconciliation.expectedBalancePaise,
                isWalletReconciled: reconciliation.isReconciled,
                hasMissingCreditAnomaly,
            },
            walletReconciliationWarnings: [...reconciliation.warnings, ...allWarnings],
            projects,
            recentTransactions: recentTxDocs.map((tx) => {
                const issuePop = tx.issueId as unknown as
                    | { _id?: Types.ObjectId; title?: string }
                    | Types.ObjectId;
                const iid =
                    issuePop && typeof issuePop === "object" && "_id" in issuePop && issuePop._id
                        ? issuePop._id.toString()
                        : tx.issueId.toString();
                const iTitle =
                    issuePop && typeof issuePop === "object" && "title" in issuePop && issuePop.title
                        ? issuePop.title
                        : "Civic Project";
                return {
                    id: tx._id.toString(),
                    issueId: iid,
                    issueTitle: iTitle,
                    type: tx.type,
                    direction: tx.direction,
                    amountPaise: toSafeIntPaise(tx.amountPaise),
                    status: tx.status,
                    description: tx.description,
                    createdAt: tx.createdAt.toISOString(),
                };
            }),
        };
    }
}
