import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { assertSafeTestMongoUri } from "../../src/infrastructure/config/env.ts";

process.env.NODE_ENV = "test";
process.env.LOG_LEVEL ??= "silent";

const backendTestEnvPath = path.resolve(import.meta.dirname, "../../.env.test");
if (fs.existsSync(backendTestEnvPath)) {
  dotenv.config({ path: backendTestEnvPath, override: true, quiet: true });
}

const resolvedUri =
  process.env.MONGODB_TEST_URI?.trim() ||
  process.env.TEST_MONGO_URI?.trim() ||
  process.env.MONGO_URI?.trim();

const safeUri = assertSafeTestMongoUri(resolvedUri);
process.env.MONGODB_TEST_URI = safeUri;
process.env.MONGO_URI = safeUri;

// Never touch live Redis Cloud in automated tests unless explicitly configured via REDIS_TEST_URL
if (process.env.REDIS_TEST_URL?.trim()) {
  process.env.REDIS_URL = process.env.REDIS_TEST_URL.trim();
} else {
  process.env.REDIS_URL ??= "redis://127.0.0.1:6399";
  process.env.REDIS_CONNECT_TIMEOUT_MS ??= "1000";
  process.env.REDIS_MAX_CONNECT_RETRIES ??= "0";
}
