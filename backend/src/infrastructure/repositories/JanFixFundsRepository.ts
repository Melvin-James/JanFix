import { Types, type ClientSession } from "mongoose";
import { JanFixFundsAccountModel } from "../models/JanFixFundsAccountModel.ts";
import { JanFixFundsTransactionModel } from "../models/JanFixFundsTransactionModel.ts";

export interface CreditJanFixFundsInput {
    issueId: string;
    donationId: string;
    amountPaise: number;
    currency: string;
    referenceId: string;
    description: string;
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
}
