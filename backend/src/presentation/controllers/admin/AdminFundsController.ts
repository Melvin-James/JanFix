import type { Request, Response, NextFunction } from "express";
import { Types } from "mongoose";
import { HttpStatusCode } from "../../../shared/enums/HttpStatusCode.ts";
import { sendSuccess, sendError } from "../../../shared/utils/ApiResponse.ts";
import { JanFixFundsRepository } from "../../../infrastructure/repositories/JanFixFundsRepository.ts";
import { DonationModel } from "../../../infrastructure/models/DonationModel.ts";
import { IssueModel } from "../../../infrastructure/models/IssueModel.ts";
import { DonationStatus } from "../../../domain/enums/DonationStatus.ts";
import { ProposalFundingType } from "../../../domain/enums/ProposalFundingType.ts";
import { IssueStatus } from "../../../domain/enums/IssueStatus.ts";
import { ProviderWalletTransactionModel } from "../../../infrastructure/models/ProviderWalletTransactionModel.ts";

const fundsRepo = new JanFixFundsRepository();

export class AdminFundsController {
    async getSummary(_req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const [
                account,
                donationAgg,
                fundedIssueCount,
                collectedFeeAgg,
                potentialFeeAgg,
                walletTxAgg,
            ] = await Promise.all([
                fundsRepo.getOrCreateAccount(),
                DonationModel.aggregate([
                    { $match: { status: DonationStatus.SUCCEEDED } },
                    {
                        $group: {
                            _id: null,
                            totalSuccessfulContributions: { $sum: 1 },
                            totalAmountContributedPaise: { $sum: "$amountPaise" },
                        },
                    },
                ]),
                IssueModel.countDocuments({
                    "fundingSnapshot.fundingType": ProposalFundingType.COMMUNITY_FUNDING,
                    "fundingSnapshot.amountRaisedPaise": { $gt: 0 },
                }),
                IssueModel.aggregate([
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
                            platformFeeCollectedPaise: { $sum: "$fundingSnapshot.platformFeePaise" },
                            fundedProviderBudgetPaise: { $sum: "$fundingSnapshot.providerBudgetPaise" },
                        },
                    },
                ]),
                IssueModel.aggregate([
                    {
                        $match: {
                            "fundingSnapshot.fundingType": ProposalFundingType.COMMUNITY_FUNDING,
                            status: IssueStatus.FUNDRAISING,
                        },
                    },
                    {
                        $group: {
                            _id: null,
                            potentialPlatformFeePaise: { $sum: "$fundingSnapshot.platformFeePaise" },
                        },
                    },
                ]),
                ProviderWalletTransactionModel.aggregate([
                    {
                        $group: {
                            _id: "$type",
                            totalPaise: { $sum: "$amountPaise" },
                        },
                    },
                ]),
            ]);

            const agg = donationAgg[0] || {
                totalSuccessfulContributions: 0,
                totalAmountContributedPaise: 0,
            };
            const collected = collectedFeeAgg[0] || {
                platformFeeCollectedPaise: 0,
                fundedProviderBudgetPaise: 0,
            };
            const potential = potentialFeeAgg[0] || {
                potentialPlatformFeePaise: 0,
            };
            const opTx = walletTxAgg.find((w) => w._id === "OPERATIONAL_SUPPORT");
            const compTx = walletTxAgg.find((w) => w._id === "COMPLETION_RELEASE");

            sendSuccess(
                res,
                {
                    totalContributionCreditsPaise: account?.totalContributionCreditsPaise ?? 0,
                    totalReversalsPaise: account?.totalReversalsPaise ?? 0,
                    totalSuccessfulContributions: agg.totalSuccessfulContributions,
                    totalAmountContributedPaise: agg.totalAmountContributedPaise,
                    fundedIssueCount,
                    platformFeeCollectedPaise: collected.platformFeeCollectedPaise,
                    potentialPlatformFeePaise: potential.potentialPlatformFeePaise,
                    fundedProviderBudgetPaise: collected.fundedProviderBudgetPaise,
                    operationalSupportCreditedPaise: opTx?.totalPaise ?? 0,
                    completionReleaseCreditedPaise: compTx?.totalPaise ?? 0,
                    currency: account?.currency ?? "inr",
                },
                "JanFix Funds summary fetched."
            );
        } catch (err) {
            next(err);
        }
    }

    async getIssueGroups(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const page = Math.max(1, parseInt(String(req.query.page || "1"), 10) || 1);
            const pageSize = Math.min(50, Math.max(1, parseInt(String(req.query.pageSize || "10"), 10) || 10));
            const skip = (page - 1) * pageSize;
            const search = typeof req.query.search === "string" ? req.query.search.trim() : "";

            const filter: Record<string, unknown> = {
                "fundingSnapshot.fundingType": ProposalFundingType.COMMUNITY_FUNDING,
            };

            if (search) {
                const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
                const regex = new RegExp(escaped, "i");
                filter.$or = [{ title: regex }, { "location.city": regex }, { "location.address": regex }];
            }

            const [issues, totalItems] = await Promise.all([
                IssueModel.find(filter)
                    .sort({ "fundingSnapshot.amountRaisedPaise": -1, updatedAt: -1 })
                    .skip(skip)
                    .limit(pageSize)
                    .populate("category", "name")
                    .lean(),
                IssueModel.countDocuments(filter),
            ]);

            const issueIds = issues.map((i) => i._id);
            const counts =
                issueIds.length > 0
                    ? await DonationModel.aggregate([
                          {
                              $match: {
                                  issueId: { $in: issueIds },
                                  status: DonationStatus.SUCCEEDED,
                              },
                          },
                          {
                              $group: {
                                  _id: "$issueId",
                                  count: { $sum: 1 },
                              },
                          },
                      ])
                    : [];

            const countMap = new Map<string, number>(
                counts.map((c) => [c._id.toString(), c.count])
            );

            sendSuccess(
                res,
                {
                    items: issues.map((d) => ({
                        id: d._id.toString(),
                        title: d.title,
                        categoryName: (d.category as unknown as { name?: string })?.name,
                        imageUrl: d.images?.[0]?.url,
                        location: d.location?.city || d.location?.address,
                        status: d.status,
                        fundingType: d.fundingSnapshot?.fundingType,
                        providerBudgetPaise: d.fundingSnapshot?.providerBudgetPaise ?? 0,
                        platformFeePaise: d.fundingSnapshot?.platformFeePaise ?? 0,
                        amountRaisedPaise: d.fundingSnapshot?.amountRaisedPaise ?? 0,
                        fundingTargetPaise: d.fundingSnapshot?.fundingTargetPaise ?? 0,
                        successfulContributions: countMap.get(d._id.toString()) ?? 0,
                    })),
                    totalItems,
                    page,
                    pageSize,
                    totalPages: Math.ceil(totalItems / pageSize),
                },
                "JanFix Funds issue groups fetched."
            );
        } catch (err) {
            next(err);
        }
    }

    async getIssueTransactions(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const issueId = req.params.issueId as string;
            if (!Types.ObjectId.isValid(issueId)) {
                sendError(res, "Invalid issue ID.", HttpStatusCode.BAD_REQUEST);
                return;
            }

            const page = Math.max(1, parseInt(String(req.query.page || "1"), 10) || 1);
            const pageSize = Math.min(50, Math.max(1, parseInt(String(req.query.pageSize || "15"), 10) || 15));
            const skip = (page - 1) * pageSize;

            const query = {
                issueId: new Types.ObjectId(issueId),
                status: DonationStatus.SUCCEEDED,
            };

            const [donations, totalItems] = await Promise.all([
                DonationModel.find(query)
                    .sort({ paidAt: -1, createdAt: -1 })
                    .skip(skip)
                    .limit(pageSize)
                    .select("donorName isAnonymous amountPaise currency status stripePaymentIntentId paidAt createdAt")
                    .lean(),
                DonationModel.countDocuments(query),
            ]);

            sendSuccess(
                res,
                {
                    transactions: donations.map((d) => ({
                        id: d._id.toString(),
                        donorName: d.isAnonymous ? "Anonymous Contributor" : d.donorName,
                        isAnonymous: d.isAnonymous,
                        amountPaise: d.amountPaise,
                        currency: d.currency,
                        status: d.status,
                        referenceId: d.stripePaymentIntentId,
                        paidAt: d.paidAt ?? d.createdAt,
                    })),
                    totalItems,
                    page,
                    pageSize,
                    totalPages: Math.ceil(totalItems / pageSize),
                },
                "Issue contribution transactions fetched."
            );
        } catch (err) {
            next(err);
        }
    }
}
