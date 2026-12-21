import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import mongoose, { type Types } from "mongoose";
import {
    assertSafeTestMongoUri,
    isExplicitTestDatabaseName,
} from "../../infrastructure/config/env.ts";
import { JanFixFundsAccountModel } from "../../infrastructure/models/JanFixFundsAccountModel.ts";
import { JanFixFundsTransactionModel } from "../../infrastructure/models/JanFixFundsTransactionModel.ts";

/**
 * Resolves a safe MongoDB URI for integration tests.
 * Prefers .env.test / MONGODB_TEST_URI / TEST_MONGO_URI and refuses to connect to the primary JanFix database.
 */
export function resolveSafeTestMongoUri(): string {
    const backendTestEnvPath = path.resolve(import.meta.dirname, "../../../.env.test");
    if (fs.existsSync(backendTestEnvPath)) {
        dotenv.config({ path: backendTestEnvPath, override: true });
    }

    const candidate =
        process.env.MONGODB_TEST_URI?.trim() ||
        process.env.TEST_MONGO_URI?.trim() ||
        process.env.MONGO_URI?.trim();

    return assertSafeTestMongoUri(candidate);
}

function assertSafeConnectedTestLedgerDatabase(): string {
    if (mongoose.connection.readyState !== 1) {
        throw new Error(
            "SAFETY ABORT: Refusing to run cleanupTestJanFixFundsLedger without an active MongoDB test connection."
        );
    }

    const dbName = mongoose.connection.name;
    if (!isExplicitTestDatabaseName(dbName) || dbName.trim().toLowerCase() === "janfix") {
        throw new Error(
            `SAFETY ABORT: Refusing to run cleanupTestJanFixFundsLedger against non-test MongoDB database "${dbName || "unknown"}".`
        );
    }

    return dbName;
}

/**
 * Atomically deletes ONLY the JanFixFundsTransaction records belonging to the given
 * test issueIds and donationIds, and atomically reverts ONLY their exact credit delta
 * on the singleton JanFixFundsAccount without ever resetting or overwriting its balance.
 *
 * Refuses to execute unless Mongoose is actively connected to an explicit test database.
 */
export async function cleanupTestJanFixFundsLedger(params: {
    issueIds: Types.ObjectId[];
    donationIds: Types.ObjectId[];
}): Promise<number> {
    if (mongoose.connection.readyState === 1) {
        assertSafeConnectedTestLedgerDatabase();
    }

    const { issueIds, donationIds } = params;
    if (issueIds.length === 0 || donationIds.length === 0) {
        return 0;
    }

    assertSafeConnectedTestLedgerDatabase();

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
