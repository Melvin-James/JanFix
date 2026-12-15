
import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const backendRootEnvPath = path.resolve(import.meta.dirname, "../../../.env");
if (!process.env.MONGO_URI && fs.existsSync(backendRootEnvPath)) {
  dotenv.config({ path: backendRootEnvPath });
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

export const env = result.data;

export function resolveTrustProxySetting(
  rawTrustProxy?: string
): boolean | number | string | undefined {
  if (!rawTrustProxy) return undefined;
  if (rawTrustProxy.toLowerCase() === "false") return false;
  if (/^\d+$/.test(rawTrustProxy)) return Number(rawTrustProxy);
  return rawTrustProxy;
}
