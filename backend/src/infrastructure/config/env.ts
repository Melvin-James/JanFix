
import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { z } from "zod";

export function extractMongoDatabaseName(uri: string): string | null {
  const withoutQuery = uri.split("?")[0] ?? "";
  const schemeIdx = withoutQuery.indexOf("://");
  if (schemeIdx === -1) return null;
  const afterScheme = withoutQuery.slice(schemeIdx + 3);
  const slashIdx = afterScheme.indexOf("/");
  if (slashIdx === -1) return null;
  const dbName = afterScheme.slice(slashIdx + 1).trim();
  return dbName.length > 0 ? dbName : null;
}

/**
 * Validates that a MongoDB database name explicitly targets a dedicated test database
 * (such as `janfix_test`, `janfix_unit_test`, or `janfix-test`).
 * Rejects primary/system databases (`janfix`, `admin`, `local`, `config`) and bare `test`.
 */
export function isExplicitTestDatabaseName(dbName: string | null | undefined): boolean {
  if (!dbName) return false;
  const normalized = dbName.trim().toLowerCase();
  if (
    normalized === "janfix" ||
    normalized === "admin" ||
    normalized === "local" ||
    normalized === "config" ||
    normalized === "test"
  ) {
    return false;
  }
  return normalized === "janfix_test" || /^[a-z0-9][a-z0-9_-]*[_-]test$/.test(normalized);
}

export function assertSafeTestMongoUri(uri: string | undefined): string {
  const trimmed = uri?.trim();
  if (!trimmed) {
    throw new Error(
      "Missing test database URI. Set MONGODB_TEST_URI (or TEST_MONGO_URI) to an isolated test database such as janfix_test."
    );
  }
  const dbName = extractMongoDatabaseName(trimmed);
  if (!isExplicitTestDatabaseName(dbName)) {
    throw new Error(
      `Refusing to run tests against non-test MongoDB database "${dbName ?? "unknown"}". Configure MONGODB_TEST_URI to point to janfix_test.`
    );
  }
  return trimmed;
}

const isTestEnv = process.env.NODE_ENV === "test";
const backendRootDir = path.resolve(import.meta.dirname, "../../..");

if (isTestEnv) {
  const backendTestEnvPath = path.resolve(backendRootDir, ".env.test");
  if (!process.env.MONGODB_TEST_URI && fs.existsSync(backendTestEnvPath)) {
    dotenv.config({ path: backendTestEnvPath, quiet: true });
  }
  const resolvedTestMongoUri =
    process.env.MONGODB_TEST_URI?.trim() ||
    process.env.TEST_MONGO_URI?.trim() ||
    process.env.MONGO_URI?.trim();
  if (resolvedTestMongoUri) {
    process.env.MONGO_URI = assertSafeTestMongoUri(resolvedTestMongoUri);
  }
} else {
  dotenv.config();

  const backendRootEnvPath = path.resolve(backendRootDir, ".env");
  if (!process.env.MONGO_URI && fs.existsSync(backendRootEnvPath)) {
    dotenv.config({ path: backendRootEnvPath });
  }
}

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(5000),

  MONGO_URI: z
    .string()
    .trim()
    .min(1)
    .refine((value) => /^mongodb(\+srv)?:\/\//i.test(value), {
      message: "MONGO_URI must use the mongodb:// or mongodb+srv:// scheme",
    }),
  MONGODB_TEST_URI: z
    .string()
    .trim()
    .optional(),
  MONGO_SERVER_SELECTION_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(1000)
    .max(60000)
    .default(10000),

  REDIS_URL: z
    .string()
    .trim()
    .min(1)
    .refine((value) => /^(rediss?:\/\/|unix:)/i.test(value), {
      message: "REDIS_URL must use redis://, rediss://, or unix: scheme",
    }),
  REDIS_CONNECT_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(1000)
    .max(60000)
    .default(8000),
  REDIS_MAX_CONNECT_RETRIES: z.coerce
    .number()
    .int()
    .min(0)
    .max(20)
    .default(3),

  CLIENT_URL: z.string().trim().url().default("http://localhost:5173"),
  TRUST_PROXY: z
    .string()
    .trim()
    .optional()
    .refine((value) => value === undefined || value.toLowerCase() !== "true", {
      message:
        "TRUST_PROXY must not be set to permissive 'true'; use a hop count (e.g. '1') or 'loopback'",
    }),

  JWT_ACCESS_SECRET: z.string().min(1),
  JWT_REFRESH_SECRET: z.string().min(1),
  JWT_RESET_SECRET: z.string().min(1),

  EMAIL_USER: z.string().min(1),
  EMAIL_PASS: z.string().min(1),
  GOOGLE_CLIENT_ID: z.string().min(1),

  AWS_REGION: z.string().min(1),
  AWS_BUCKET_NAME: z.string().min(1),
  AWS_ACCESS_KEY_ID: z.string().min(1),
  AWS_SECRET_ACCESS_KEY: z.string().min(1),

  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),

  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
    .default("info"),

  GEMINI_API_KEY: z.string().min(1),

  GEMINI_MODEL: z.string().min(1).default("gemini-3.8-flash"),

  STRIPE_SECRET_KEY: z.string().min(1),
  STRIPE_WEBHOOK_SECRET: z.string().min(1),
  STRIPE_CURRENCY: z.string().default("inr"),
});

const result = envSchema.safeParse(process.env);

if (!result.success) {
  console.error("Invalid environment configuration:");
  console.error(result.error.flatten().fieldErrors);
  process.exit(1);
}

if (result.data.NODE_ENV === "test") {
  assertSafeTestMongoUri(result.data.MONGO_URI);
}

export const env = result.data;

export function resolveTrustProxySetting(
  rawTrustProxy?: string
): boolean | number | string | undefined {
  if (!rawTrustProxy) return undefined;
  if (rawTrustProxy.toLowerCase() === "false") return false;
  if (/^\d+$/.test(rawTrustProxy)) return Number(rawTrustProxy);
  return rawTrustProxy;
}
