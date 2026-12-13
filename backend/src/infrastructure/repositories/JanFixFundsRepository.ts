import { Types, type ClientSession } from "mongoose";
import { DonationStatus } from "../../domain/enums/DonationStatus.ts";
import { IssueStatus } from "../../domain/enums/IssueStatus.ts";
import { ProposalFundingType } from "../../domain/enums/ProposalFundingType.ts";
import type { IProviderWalletRepository } from "../../domain/interface/IProviderWalletRepository.ts";
import { DonationModel } from "../models/DonationModel.ts";
import { IssueModel } from "../models/IssueModel.ts";
import { JanFixFundsAccountModel } from "../models/JanFixFundsAccountModel.ts";
import { JanFixFundsTransactionModel } from "../models/JanFixFundsTransactionModel.ts";
import { ProviderWalletRepository } from "./ProviderWalletRepository.ts";

export interface CreditJanFixFundsInput {
    issueId: string;
    donationId: string;
    amountPaise: number;
    currency: string;
    referenceId: string;
    description: string;
}

export interface AdminJanFixFundsSummary {
    totalContributionCreditsPaise: number;
    totalReversalsPaise: number;
    totalSuccessfulContributions: number;
    totalAmountContributedPaise: number;
    fundedIssueCount: number;
    platformFeeCollectedPaise: number;
    potentialPlatformFeePaise: number;
    fundedProviderBudgetPaise: number;
    operationalSupportCreditedPaise: number;
    completionReleaseCreditedPaise: number;
    currency: string;
}

export class JanFixFundsRepository {
    async getOrCreateAccount(session?: ClientSession) {
        return await JanFixFundsAccountModel.findOneAndUpdate(
            { key: "DEFAULT" },
            {
                $setOnInsert: {
                    key: "DEFAULT",
                    balancePaise: 0,
                    totalContributionCreditsPaise: 0,
                    totalReversalsPaise: 0,
                    currency: "inr",
                },
            },
            {
                upsert: true,
                returnDocument: "after",
                ...(session ? { session } : {}),
            }
        ).lean();
    }

    async creditContributionAtomic(
        input: CreditJanFixFundsInput,
        session: ClientSession
    ): Promise<void> {
        const tx = new JanFixFundsTransactionModel({
            issueId: new Types.ObjectId(input.issueId),
            donationId: new Types.ObjectId(input.donationId),
            type: "CONTRIBUTION_RECEIVED",
            direction: "CREDIT",
            amountPaise: input.amountPaise,
            currency: input.currency.toLowerCase(),
            status: "POSTED",
            description: input.description,
            referenceId: input.referenceId,
        });

        await tx.save({ session });

        await JanFixFundsAccountModel.findOneAndUpdate(
            { key: "DEFAULT" },
            {
                $inc: {
                    balancePaise: input.amountPaise,
                    totalContributionCreditsPaise: input.amountPaise,
                },
                $setOnInsert: {
                    key: "DEFAULT",
                    totalReversalsPaise: 0,
                    currency: input.currency.toLowerCase(),
                },
            },
            { upsert: true, returnDocument: "after", session }
        );
    }

    /**
     * Computes the authoritative JanFix Funds accounting summary in integer paise.
     * Contributions are aggregated strictly from SUCCEEDED Donation records and
     * remain strictly isolated from ProviderWallet / ProviderWalletTransaction totals.
     */
    async getAdminFundsSummary(
        walletRepository: IProviderWalletRepository = new ProviderWalletRepository()
    ): Promise<AdminJanFixFundsSummary> {
        const [
            donationAgg,
            reversalAgg,
            fundedIssueCount,
            collectedFeeAgg,
            potentialFeeAgg,
            releaseTotals,
        ] = await Promise.all([
            DonationModel.aggregate<{
                _id: null;
                totalSuccessfulContributions: number;
                totalAmountContributedPaise: number;
            }>([
                { $match: { status: DonationStatus.SUCCEEDED } },
                {
                    $group: {
                        _id: null,
                        totalSuccessfulContributions: { $sum: 1 },
                        totalAmountContributedPaise: { $sum: "$amountPaise" },
                    },
                },
            ]),
            JanFixFundsTransactionModel.aggregate<{
                _id: null;
                totalReversalsPaise: number;
            }>([
                {
                    $match: {
                        type: "CONTRIBUTION_REVERSAL",
                        status: "POSTED",
                    },
                },
                {
                    $group: {
                        _id: null,
                        totalReversalsPaise: { $sum: "$amountPaise" },
                    },
                },
            ]),
            IssueModel.countDocuments({
                "fundingSnapshot.fundingType": ProposalFundingType.COMMUNITY_FUNDING,
                "fundingSnapshot.amountRaisedPaise": { $gt: 0 },
            }),
            IssueModel.aggregate<{
                _id: null;
                platformFeeCollectedPaise: number;
                fundedProviderBudgetPaise: number;
            }>([
                {
                    $match: {
                        "fundingSnapshot.fundingType": ProposalFundingType.COMMUNITY_FUNDING,
                        status: {
                            $in: [
                                IssueStatus.GOAL_REACHED,
                                IssueStatus.PLANNED,
                                IssueStatus.ONGOING,
                                IssueStatus.COMPLETED,
                                IssueStatus.RESOLVED,
                            ],
                        },
                    },
                },
                {
                    $group: {
                        _id: null,
                        platformFeeCollectedPaise: {
                            $sum: { $ifNull: ["$fundingSnapshot.platformFeePaise", 0] },
                        },
                        fundedProviderBudgetPaise: {
                            $sum: { $ifNull: ["$fundingSnapshot.providerBudgetPaise", 0] },
                        },
                    },
                },
            ]),
            IssueModel.aggregate<{
                _id: null;
                potentialPlatformFeePaise: number;
            }>([
                {
                    $match: {
                        "fundingSnapshot.fundingType": ProposalFundingType.COMMUNITY_FUNDING,
                        status: IssueStatus.FUNDRAISING,
                    },
                },
                {
                    $group: {
                        _id: null,
                        potentialPlatformFeePaise: {
                            $sum: { $ifNull: ["$fundingSnapshot.platformFeePaise", 0] },
                        },
                    },
                },
            ]),
            walletRepository.getAdminReleaseTotals(),
        ]);

        const agg = donationAgg[0] ?? {
            totalSuccessfulContributions: 0,
            totalAmountContributedPaise: 0,
        };
        const reversals = reversalAgg[0] ?? { totalReversalsPaise: 0 };
        const collected = collectedFeeAgg[0] ?? {
            platformFeeCollectedPaise: 0,
            fundedProviderBudgetPaise: 0,
        };
        const potential = potentialFeeAgg[0] ?? {
            potentialPlatformFeePaise: 0,
        };

        const authoritativeGrossContributionsPaise = Math.trunc(agg.totalAmountContributedPaise);

        return {
            totalContributionCreditsPaise: authoritativeGrossContributionsPaise,
            totalReversalsPaise: Math.trunc(reversals.totalReversalsPaise),
            totalSuccessfulContributions: agg.totalSuccessfulContributions,
            totalAmountContributedPaise: authoritativeGrossContributionsPaise,
            fundedIssueCount,
            platformFeeCollectedPaise: Math.trunc(collected.platformFeeCollectedPaise),
            potentialPlatformFeePaise: Math.trunc(potential.potentialPlatformFeePaise),
            fundedProviderBudgetPaise: Math.trunc(collected.fundedProviderBudgetPaise),
            operationalSupportCreditedPaise: Math.trunc(releaseTotals.operationalSupportReleasedPaise),
            completionReleaseCreditedPaise: Math.trunc(releaseTotals.completionReleasePaise),
            currency: "inr",
        };
    }
}
