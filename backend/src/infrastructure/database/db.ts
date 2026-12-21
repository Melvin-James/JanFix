import mongoose from "mongoose";
import { env, assertSafeTestMongoUri, isExplicitTestDatabaseName } from "../config/env.ts";
import logger from "../../shared/utils/logger.ts";

let listenersRegistered = false;

function registerConnectionListeners(): void {
    if (listenersRegistered) return;
    listenersRegistered = true;

    mongoose.connection.on("error", (error: unknown) => {
        logger.error({ err: error }, "MongoDB connection error");
    });

    mongoose.connection.on("disconnected", () => {
        logger.warn("MongoDB disconnected");
    });

    mongoose.connection.on("reconnected", () => {
        logger.info("MongoDB reconnected");
    });
}

const connectDB = async (): Promise<mongoose.Connection> => {
    registerConnectionListeners();

    if (mongoose.connection.readyState === 1) {
        return mongoose.connection;
    }

    try {
        const targetUri =
            env.NODE_ENV === "test"
                ? assertSafeTestMongoUri(env.MONGODB_TEST_URI || env.MONGO_URI)
                : env.MONGO_URI;

        await mongoose.connect(targetUri, {
            serverSelectionTimeoutMS: env.MONGO_SERVER_SELECTION_TIMEOUT_MS,
        });

        if (env.NODE_ENV === "test" && !isExplicitTestDatabaseName(mongoose.connection.name)) {
            await mongoose.disconnect();
            throw new Error(
                `Refusing to keep test connection to non-test database "${mongoose.connection.name || "unknown"}".`
            );
        }

        logger.info(
            { dbName: mongoose.connection.name || undefined },
            "MongoDB Connected"
        );
        return mongoose.connection;
    } catch (error: unknown) {
        logger.error({ err: error }, "MongoDB Connection failed");
        throw error;
    }
};

export async function disconnectDB(): Promise<void> {
    if (mongoose.connection.readyState === 0) {
        return;
    }
    await mongoose.disconnect();
    logger.info("MongoDB connection closed");
}

export default connectDB;