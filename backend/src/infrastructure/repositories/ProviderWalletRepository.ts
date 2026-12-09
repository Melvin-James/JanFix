import { Types, type ClientSession } from "mongoose";
import type {
    CreditWalletInput,
    IProviderWalletRepository,
} from "../../domain/interface/IProviderWalletRepository.ts";
import type {
    ProviderWallet,
    ProviderWalletTransaction,
    WalletTransactionType,
} from "../../domain/entities/ProviderWallet.ts";
import { ProviderWalletModel } from "../models/ProviderWalletModel.ts";
import { ProviderWalletTransactionModel } from "../models/ProviderWalletTransactionModel.ts";

export class ProviderWalletRepository implements IProviderWalletRepository {
    async getOrCreateWallet(
        providerUserId: string,
        session?: ClientSession
    ): Promise<ProviderWallet> {
        const doc = await ProviderWalletModel.findOneAndUpdate(
            { providerUserId: new Types.ObjectId(providerUserId) },
            {
                $setOnInsert: {
                    providerUserId: new Types.ObjectId(providerUserId),
                    balancePaise: 0,
                    totalCreditedPaise: 0,
                },
            },
            {
                upsert: true,
                returnDocument: "after",
                ...(session ? { session } : {}),
            }
        );

        return {
            id: doc._id.toString(),
            providerUserId: doc.providerUserId.toString(),
            balancePaise: doc.balancePaise,
            totalCreditedPaise: doc.totalCreditedPaise,
            createdAt: doc.createdAt,
            updatedAt: doc.updatedAt,
        };
    }

    async creditWalletAtomic(
        input: CreditWalletInput,
        session: ClientSession
    ): Promise<{ wallet: ProviderWallet; transaction: ProviderWalletTransaction }> {
        const txDoc = new ProviderWalletTransactionModel({
            providerUserId: new Types.ObjectId(input.providerUserId),
            issueId: new Types.ObjectId(input.issueId),
            proposalId: new Types.ObjectId(input.proposalId),
            type: input.type,
            direction: "CREDIT",
            amountPaise: input.amountPaise,
            status: "COMPLETED",
            description: input.description,
            releasedBy: new Types.ObjectId(input.releasedBy),
        });

        const savedTx = await txDoc.save({ session });

        const walletDoc = await ProviderWalletModel.findOneAndUpdate(
            { providerUserId: new Types.ObjectId(input.providerUserId) },
            {
                $inc: {
                    balancePaise: input.amountPaise,
                    totalCreditedPaise: input.amountPaise,
                },
            },
            {
                upsert: true,
                returnDocument: "after",
                session,
            }
        );

        return {
            wallet: {
                id: walletDoc._id.toString(),
                providerUserId: walletDoc.providerUserId.toString(),
                balancePaise: walletDoc.balancePaise,
                totalCreditedPaise: walletDoc.totalCreditedPaise,
                createdAt: walletDoc.createdAt,
                updatedAt: walletDoc.updatedAt,
            },
            transaction: {
                id: savedTx._id.toString(),
                providerUserId: savedTx.providerUserId.toString(),
                issueId: savedTx.issueId.toString(),
                proposalId: savedTx.proposalId.toString(),
                type: savedTx.type,
                direction: savedTx.direction,
                amountPaise: savedTx.amountPaise,
                status: savedTx.status,
                description: savedTx.description,
                releasedBy: savedTx.releasedBy.toString(),
                createdAt: savedTx.createdAt,
                updatedAt: savedTx.updatedAt,
            },
        };
    }

    async getTransactionsByProvider(
        providerUserId: string,
        page: number,
        limit: number
    ): Promise<{ transactions: ProviderWalletTransaction[]; total: number }> {
        const skip = Math.max(0, (page - 1) * limit);
        const query = { providerUserId: new Types.ObjectId(providerUserId) };

        const [docs, total] = await Promise.all([
            ProviderWalletTransactionModel.find(query)
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limit)
                .populate("issueId", "title"),
            ProviderWalletTransactionModel.countDocuments(query),
        ]);

        const transactions: ProviderWalletTransaction[] = docs.map((doc) => {
            const issuePop = doc.issueId as unknown as { _id?: Types.ObjectId; title?: string } | Types.ObjectId;
            const issueIdStr =
                issuePop && typeof issuePop === "object" && "_id" in issuePop && issuePop._id
                    ? issuePop._id.toString()
                    : doc.issueId.toString();
            const issueTitle =
                issuePop && typeof issuePop === "object" && "title" in issuePop
                    ? issuePop.title
                    : undefined;

            return {
                id: doc._id.toString(),
                providerUserId: doc.providerUserId.toString(),
                issueId: issueIdStr,
                issueTitle,
                proposalId: doc.proposalId.toString(),
                type: doc.type,
                direction: doc.direction,
                amountPaise: doc.amountPaise,
                status: doc.status,
                description: doc.description,
                releasedBy: doc.releasedBy.toString(),
                createdAt: doc.createdAt,
                updatedAt: doc.updatedAt,
            };
        });

        return { transactions, total };
    }

    async hasTransactionForIssue(
        issueId: string,
        type: WalletTransactionType
    ): Promise<boolean> {
        const count = await ProviderWalletTransactionModel.countDocuments({
            issueId: new Types.ObjectId(issueId),
            type,
        });
        return count > 0;
    }
}
