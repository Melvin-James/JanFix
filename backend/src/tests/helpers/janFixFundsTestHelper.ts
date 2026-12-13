import assert from "node:assert/strict";
import type { Types } from "mongoose";
import { JanFixFundsAccountModel } from "../../infrastructure/models/JanFixFundsAccountModel.ts";
import { JanFixFundsTransactionModel } from "../../infrastructure/models/JanFixFundsTransactionModel.ts";

/**
 * Resolves a safe MongoDB URI for integration tests.
 * Prefers TEST_MONGO_URI; refuses to run against production when TEST_MONGO_URI is unset.
 */
export function resolveSafeTestMongoUri(): string {
    const testMongoUri = process.env.TEST_MONGO_URI?.trim();
    if (testMongoUri) {
        return testMongoUri;
    }

    if (process.env.NODE_ENV === "production") {
        throw new Error(
            "Refusing to run integration tests against production MONGO_URI. Set TEST_MONGO_URI to an isolated test database."
        );
    }

    const mongoUri = process.env.MONGO_URI?.trim();
    assert(mongoUri, "TEST_MONGO_URI or MONGO_URI must be provided in .env");
    return mongoUri;
}

/**
 * Atomically deletes ONLY the JanFixFundsTransaction records belonging to the given
 * test issueIds and donationIds, and atomically reverts ONLY their exact credit delta
 * on the singleton JanFixFundsAccount without ever resetting or overwriting its balance.
 */
export async function cleanupTestJanFixFundsLedger(params: {
    issueIds: Types.ObjectId[];
    donationIds: Types.ObjectId[];
}): Promise<number> {
    const { issueIds, donationIds } = params;
    if (issueIds.length === 0 || donationIds.length === 0) {
        return 0;
    }

    const testTxs = await JanFixFundsTransactionModel.find({
        issueId: { $in: issueIds },
        donationId: { $in: donationIds },
    })
        .select("_id type direction amountPaise")
        .lean();

    let revertedCreditsPaise = 0;

    for (const tx of testTxs) {
        const deleted = await JanFixFundsTransactionModel.findOneAndDelete({ _id: tx._id }).lean();
        if (!deleted) continue;

        if (deleted.type === "CONTRIBUTION_RECEIVED" && deleted.direction === "CREDIT") {
            revertedCreditsPaise += deleted.amountPaise;
        }
    }

    if (revertedCreditsPaise > 0) {
        await JanFixFundsAccountModel.findOneAndUpdate(
            {
                key: "DEFAULT",
                balancePaise: { $gte: revertedCreditsPaise },
                totalContributionCreditsPaise: { $gte: revertedCreditsPaise },
            },
            {
                $inc: {
                    balancePaise: -revertedCreditsPaise,
                    totalContributionCreditsPaise: -revertedCreditsPaise,
                },
            }
        );
    }

    return revertedCreditsPaise;
}
