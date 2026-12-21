import mongoose, { type Types } from "mongoose";
import {
  assertSafeTestMongoUri,
  isExplicitTestDatabaseName,
} from "../../src/infrastructure/config/env.ts";

export function assertConnectedToSafeTestDatabase(): string {
  const dbName = mongoose.connection.name;
  if (mongoose.connection.readyState !== 1) {
    throw new Error("MongoDB test connection is not established.");
  }
  if (!isExplicitTestDatabaseName(dbName) || dbName.toLowerCase() === "janfix") {
    throw new Error(
      `SAFETY ABORT: Connected database "${dbName || "unknown"}" is not an explicit test database.`
    );
  }
  return dbName;
}

export async function connectTestDatabase(): Promise<mongoose.Connection> {
  const uri = assertSafeTestMongoUri(
    process.env.MONGODB_TEST_URI || process.env.TEST_MONGO_URI || process.env.MONGO_URI
  );

  if (mongoose.connection.readyState === 1) {
    assertConnectedToSafeTestDatabase();
    return mongoose.connection;
  }

  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10_000,
  });

  try {
    assertConnectedToSafeTestDatabase();
  } catch (error) {
    await mongoose.disconnect();
    throw error;
  }

  return mongoose.connection;
}

export async function disconnectTestDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

export interface DeletableModel {
  deleteMany(filter: { _id: { $in: (string | Types.ObjectId)[] } }): Promise<unknown>;
}

export interface TrackedCleanupItem {
  model: DeletableModel;
  ids: (string | Types.ObjectId)[];
}

/**
 * Safely deletes ONLY test-owned documents tracked during a test suite,
 * after verifying the active connection targets an isolated test database.
 */
export async function deleteTestOwnedDocuments(items: TrackedCleanupItem[]): Promise<void> {
  if (mongoose.connection.readyState !== 1) return;
  assertConnectedToSafeTestDatabase();

  for (const { model, ids } of items) {
    if (ids.length === 0) continue;
    await model.deleteMany({ _id: { $in: ids } });
    ids.length = 0;
  }
}
