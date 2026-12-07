import redisClient from "../config/redis.ts";

const WINDOW_SECONDS = 10;
const MAX_MESSAGES_PER_WINDOW = 15;

// In-memory fallback for single-instance or when Redis is unavailable
const memoryBuckets = new Map<string, { count: number; resetAt: number }>();

export async function checkChatRateLimit(userId: string): Promise<boolean> {
    try {
        if (redisClient.isReady) {
            const key = `chat_rl:${userId}`;
            const count = await redisClient.incr(key);
            if (count === 1) {
                await redisClient.expire(key, WINDOW_SECONDS);
            }
            return count <= MAX_MESSAGES_PER_WINDOW;
        }
    } catch {
        // Fall through to in-memory limiter if Redis fails
    }

    const now = Date.now();
    const bucket = memoryBuckets.get(userId);
    if (!bucket || now > bucket.resetAt) {
        memoryBuckets.set(userId, {
            count: 1,
            resetAt: now + WINDOW_SECONDS * 1000,
        });
        return true;
    }

    bucket.count += 1;
    return bucket.count <= MAX_MESSAGES_PER_WINDOW;
}
