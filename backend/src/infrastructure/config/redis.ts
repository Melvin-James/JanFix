import { createClient } from "redis";
import { env } from "./env.ts";
import logger from "../../shared/utils/logger.ts";

function sanitizeRedisTarget(redisUrl: string): string {
  if (redisUrl.startsWith("unix:")) {
    return "unix-socket";
  }
  try {
    const parsed = new URL(redisUrl);
    const port = parsed.port ? `:${parsed.port}` : "";
    return `${parsed.protocol}//${parsed.hostname}${port}`;
  } catch {
    return "redis://[invalid-url]";
  }
}

const redisTarget = sanitizeRedisTarget(env.REDIS_URL);

const redisClient = createClient({
  url: env.REDIS_URL,
  disableOfflineQueue: true,
  pingInterval: 60_000,
  socket: {
    connectTimeout: env.REDIS_CONNECT_TIMEOUT_MS,
    reconnectStrategy: (retries, cause) => {
      if (retries >= env.REDIS_MAX_CONNECT_RETRIES) {
        return new Error(
          `Redis connection aborted after ${retries + 1} attempts: ${cause.message}`
        );
      }
      const delayMs = Math.min(500 * 2 ** retries, 3000);
      logger.warn(
        {
          target: redisTarget,
          attempt: retries + 1,
          maxRetries: env.REDIS_MAX_CONNECT_RETRIES,
          delayMs,
          reason: cause.message,
        },
        "Redis connection attempt failed; scheduling retry"
      );
      return delayMs;
    },
  },
});

redisClient.on("error", (err: Error) => {
  logger.error(
    { err, target: redisTarget },
    "Redis Error"
  );
});

redisClient.on("ready", () => {
  logger.info({ target: redisTarget }, "Redis Connected");
});

redisClient.on("end", () => {
  logger.info({ target: redisTarget }, "Redis connection closed");
});

let connectPromise: Promise<boolean> | null = null;

export async function connectRedis(): Promise<boolean> {
  if (redisClient.isReady) {
    return true;
  }
  if (connectPromise) {
    return connectPromise;
  }

  connectPromise = (async () => {
    try {
      await redisClient.connect();
      return redisClient.isReady;
    } catch (error: unknown) {
      if (redisClient.isOpen) {
        redisClient.destroy();
      }
      logger.error(
        { err: error, target: redisTarget },
        "Redis connection failed; OTP features requiring Redis will return 503 and chat rate limiting will use in-memory fallback"
      );
      return false;
    } finally {
      connectPromise = null;
    }
  })();

  return connectPromise;
}

export async function disconnectRedis(): Promise<void> {
  if (redisClient.isReady) {
    await redisClient.close();
    return;
  }
  if (redisClient.isOpen) {
    redisClient.destroy();
  }
}

export function isRedisAvailable(): boolean {
  return redisClient.isReady;
}

export default redisClient;