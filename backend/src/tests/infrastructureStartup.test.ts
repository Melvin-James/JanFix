import "./helpers/loadTestEnv.ts";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import net from "node:net";
import http from "node:http";
import express from "express";
import mongoose from "mongoose";

import { env, resolveTrustProxySetting } from "../infrastructure/config/env.ts";
import connectDB, { disconnectDB } from "../infrastructure/database/db.ts";
import {
    connectRedis,
    disconnectRedis,
    isRedisAvailable,
} from "../infrastructure/config/redis.ts";
import { RedisOtpRepository } from "../infrastructure/repositories/RedisOtpRepository.ts";
import { checkChatRateLimit } from "../infrastructure/socket/chatRateLimiter.ts";
import { OtpPurpose } from "../domain/enums/OtpPurpose.ts";
import { Role } from "../domain/enums/Role.ts";
import { HttpStatusCode } from "../shared/enums/HttpStatusCode.ts";
import ApiError from "../shared/utils/apiError.ts";
import errorMiddleware from "../presentation/middlewares/errorMiddleware.ts";

async function getUnusedPort(): Promise<number> {
    return await new Promise((resolve, reject) => {
        const srv = net.createServer();
        srv.unref();
        srv.once("error", reject);
        srv.listen(0, "127.0.0.1", () => {
            const addr = srv.address();
            if (!addr || typeof addr === "string") {
                srv.close(() => reject(new Error("Failed to allocate port")));
                return;
            }
            const port = addr.port;
            srv.close((closeErr) => {
                if (closeErr) reject(closeErr);
                else resolve(port);
            });
        });
    });
}

const ANSI_ESCAPE_REGEX = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, "g");

function stripAnsi(input: string): string {
    return input.replace(ANSI_ESCAPE_REGEX, "");
}

function runServerProcess(
    extraEnv: Record<string, string>,
    waitBeforeSigintMs: number | null,
    timeoutMs: number = 15_000
): Promise<{ code: number | null; signal: NodeJS.Signals | null; out: string; err: string }> {
    return new Promise((resolve) => {
        const child = spawn("npx", ["tsx", "src/server.ts"], {
            cwd: process.cwd(),
            env: { ...process.env, ...extraEnv },
            stdio: ["ignore", "pipe", "pipe"],
        });

        let out = "";
        let err = "";
        child.stdout.on("data", (chunk: Buffer) => {
            out += chunk.toString();
        });
        child.stderr.on("data", (chunk: Buffer) => {
            err += chunk.toString();
        });

        const sigintTimer =
            waitBeforeSigintMs !== null
                ? setTimeout(() => {
                      child.kill("SIGINT");
                  }, waitBeforeSigintMs)
                : null;

        const killTimer = setTimeout(() => {
            child.kill("SIGKILL");
        }, timeoutMs);

        child.on("close", (code, signal) => {
            if (sigintTimer) clearTimeout(sigintTimer);
            clearTimeout(killTimer);
            resolve({ code, signal, out: stripAnsi(out), err: stripAnsi(err) });
        });
    });
}

async function testRateLimiterAndTrustProxy(): Promise<void> {
    const loggedValidations: string[] = [];
    const origError = console.error;
    const origWarn = console.warn;

    console.error = (...args: unknown[]) => {
        loggedValidations.push(args.map(String).join(" "));
    };
    console.warn = (...args: unknown[]) => {
        loggedValidations.push(args.map(String).join(" "));
    };

    try {
        const { privateIssueSearchRateLimit } = await import(
            "../presentation/middlewares/privateIssueSearchRateLimit.ts"
        );

        const app = express();
        app.set("trust proxy", 1);

        let injectUserId: string | undefined;
        app.use((req, _res, next) => {
            if (injectUserId) {
                req.user = {
                    userId: injectUserId,
                    roles: [Role.USER],
                };
            }
            next();
        });

        app.get("/search-test", privateIssueSearchRateLimit, (_req, res) => {
            res.status(200).json({ ok: true });
        });

        app.get("/missing-ip-test", (req, res, next) => {
            Object.defineProperty(req, "ip", { value: undefined, configurable: true });
            privateIssueSearchRateLimit(req, res, next);
        });

        app.use(errorMiddleware);

        const server = http.createServer(app);
        await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
        const addr = server.address();
        assert(addr && typeof addr !== "string");
        const baseUrl = `http://127.0.0.1:${addr.port}`;

        try {
            // 1. User-based key keeps shared IP isolated per userId
            injectUserId = "64b000000000000000000001";
            for (let i = 0; i < 10; i++) {
                const res = await fetch(`${baseUrl}/search-test`, {
                    headers: { "X-Forwarded-For": "203.0.113.10" },
                });
                assert.equal(res.status, 200);
            }
            const limitedUserRes = await fetch(`${baseUrl}/search-test`, {
                headers: { "X-Forwarded-For": "203.0.113.10" },
            });
            assert.equal(limitedUserRes.status, 429);

            // Distinct user from same IP must not share the exhausted bucket
            injectUserId = "64b000000000000000000002";
            const otherUserRes = await fetch(`${baseUrl}/search-test`, {
                headers: { "X-Forwarded-For": "203.0.113.10" },
            });
            assert.equal(otherUserRes.status, 200);

            // 2. Unauthenticated fallback normalizes IPv6 /56 subnet safely
            injectUserId = undefined;
            for (let i = 0; i < 10; i++) {
                const res = await fetch(`${baseUrl}/search-test`, {
                    headers: { "X-Forwarded-For": `2001:db8:abcd:0001::${i + 1}` },
                });
                assert.equal(res.status, 200);
            }
            // Same /56 subnet (2001:db8:abcd:00::/56) should hit the 429 limit on 11th request
            const sameSubnetRes = await fetch(`${baseUrl}/search-test`, {
                headers: { "X-Forwarded-For": "2001:db8:abcd:00ff::99" },
            });
            assert.equal(sameSubnetRes.status, 429);

            // Different /56 subnet should still be allowed
            const otherSubnetRes = await fetch(`${baseUrl}/search-test`, {
                headers: { "X-Forwarded-For": "2001:db8:abce:0001::1" },
            });
            assert.equal(otherSubnetRes.status, 200);

            // 3. Missing req.ip fails explicitly instead of masking invalid configuration
            const missingIpRes = await fetch(`${baseUrl}/missing-ip-test`);
            assert.equal(missingIpRes.status, 400);
        } finally {
            await new Promise<void>((resolve) => server.close(() => resolve()));
        }
    } finally {
        console.error = origError;
        console.warn = origWarn;
    }

    const erlErrors = loggedValidations.filter((entry) => entry.includes("ERR_ERL_"));
    assert.equal(erlErrors.length, 0, `Unexpected express-rate-limit validation logs: ${erlErrors.join("; ")}`);

    // Verify resolveTrustProxySetting helper
    assert.equal(resolveTrustProxySetting(undefined), undefined);
    assert.equal(resolveTrustProxySetting("1"), 1);
    assert.equal(resolveTrustProxySetting("loopback"), "loopback");
    assert.equal(resolveTrustProxySetting("false"), false);

    console.log("PASS: Rate limiter IPv6 + user key + trust proxy helper");
}

async function testRedisAndMongoLifecycle(): Promise<void> {
    const otpRepo = new RedisOtpRepository();

    // Ensure Redis starts disconnected in test process
    await disconnectRedis();
    assert.equal(isRedisAvailable(), false);

    // 1. Mandatory Redis consumer (OTP) must fail explicitly with 503 when disconnected
    await assert.rejects(
        () => otpRepo.saveOtp("test@example.com", "hashed-otp", OtpPurpose.VERIFY_ACCOUNT),
        (err: unknown) =>
            err instanceof ApiError && err.statusCode === HttpStatusCode.SERVICE_UNAVAILABLE
    );
    await assert.rejects(
        () => otpRepo.getOtp("test@example.com", OtpPurpose.VERIFY_ACCOUNT),
        (err: unknown) =>
            err instanceof ApiError && err.statusCode === HttpStatusCode.SERVICE_UNAVAILABLE
    );
    await assert.rejects(
        () => otpRepo.deleteOtp("test@example.com", OtpPurpose.VERIFY_ACCOUNT),
        (err: unknown) =>
            err instanceof ApiError && err.statusCode === HttpStatusCode.SERVICE_UNAVAILABLE
    );

    // 2. Optional Redis consumer (chat rate limiter) safely uses in-memory fallback
    const chatAllowed = await checkChatRateLimit(`infra-test-${Date.now()}`);
    assert.equal(chatAllowed, true);

    // 3. Real Redis connect / disconnect verification (if reachable from environment)
    const connected = await connectRedis();
    if (connected) {
        assert.equal(isRedisAvailable(), true);
        const testEmail = `infra-test-${Date.now()}@janfix.local`;
        await otpRepo.saveOtp(testEmail, "123456", OtpPurpose.VERIFY_ACCOUNT);
        const fetched = await otpRepo.getOtp(testEmail, OtpPurpose.VERIFY_ACCOUNT);
        assert.equal(fetched, "123456");
        await otpRepo.deleteOtp(testEmail, OtpPurpose.VERIFY_ACCOUNT);
        await disconnectRedis();
        assert.equal(isRedisAvailable(), false);
        console.log("PASS: Redis connect, OTP operations, degraded 503 guard, and disconnect");
    } else {
        console.log("PASS (degraded): Redis unreachable in test env; verified explicit 503 + fallback");
    }

    // 4. Real MongoDB connect / disconnect verification
    assert.ok(env.MONGO_URI);
    await connectDB();
    assert.equal(mongoose.connection.readyState, 1);
    await disconnectDB();
    assert.equal(mongoose.connection.readyState, 0);
    console.log("PASS: MongoDB connectDB and disconnectDB lifecycle");
}

async function testServerStartupSequencing(): Promise<void> {
    // 1. Critical MongoDB failure must fail startup without launching HTTP or Socket.IO
    const failMongoPort = await getUnusedPort();
    const mongoFailResult = await runServerProcess(
        {
            PORT: String(failMongoPort),
            MONGODB_TEST_URI: "mongodb://127.0.0.1:27999/janfix_unreachable_test",
            MONGO_URI: "mongodb://127.0.0.1:27999/janfix_unreachable_test",
            MONGO_SERVER_SELECTION_TIMEOUT_MS: "1500",
        },
        null
    );
    assert.equal(mongoFailResult.code, 1, "Server must exit with code 1 when MongoDB fails");
    assert(!mongoFailResult.out.includes("Socket.IO server initialized"));
    assert(!mongoFailResult.out.includes(`Server running on port ${failMongoPort}`));
    assert(mongoFailResult.out.includes("MongoDB Connection failed"));

    // 2. Port collision (EADDRINUSE) must fail cleanly instead of claiming Socket.IO initialized
    const busyServer = net.createServer();
    await new Promise<void>((resolve) => busyServer.listen(0, "127.0.0.1", resolve));
    const busyAddr = busyServer.address();
    assert(busyAddr && typeof busyAddr !== "string");
    try {
        const collisionResult = await runServerProcess(
            { PORT: String(busyAddr.port) },
            null
        );
        assert.equal(collisionResult.code, 1);
        assert(!collisionResult.out.includes("Socket.IO server initialized"));
        assert(!collisionResult.out.includes(`Server running on port ${busyAddr.port}`));
    } finally {
        await new Promise<void>((resolve) => busyServer.close(() => resolve()));
    }

    // 3. Unreachable Redis degrades safely without infinite retry spam when Mongo succeeds
    const degradedPort = await getUnusedPort();
    const redisDegradedResult = await runServerProcess(
        {
            PORT: String(degradedPort),
            REDIS_URL: "redis://127.0.0.1:63999",
            REDIS_CONNECT_TIMEOUT_MS: "1000",
            REDIS_MAX_CONNECT_RETRIES: "1",
        },
        4500
    );
    assert.equal(redisDegradedResult.code, 0, `Expected clean SIGINT shutdown, stderr=${redisDegradedResult.err}`);
    assert(redisDegradedResult.out.includes("MongoDB Connected"));
    assert(redisDegradedResult.out.includes("redisConnected\": false") || redisDegradedResult.out.includes("redisConnected: false"));
    assert(redisDegradedResult.out.includes("MongoDB connection closed"));

    // 4. Healthy startup + graceful SIGINT shutdown
    const healthyPort = await getUnusedPort();
    const healthyResult = await runServerProcess({ PORT: String(healthyPort) }, 4000);
    assert.equal(healthyResult.code, 0);
    assert(healthyResult.out.includes("MongoDB Connected"));
    assert(healthyResult.out.includes("Socket.IO server initialized"));
    assert(healthyResult.out.includes(`Server running on port ${healthyPort}`));
    assert(healthyResult.out.includes("Shutting down JanFix backend"));
    assert(healthyResult.out.includes("Socket.IO server closed"));
    assert(healthyResult.out.includes("MongoDB connection closed"));
    assert(!healthyResult.err.includes("ERR_ERL_KEY_GEN_IPV6"));

    console.log("PASS: Server startup sequencing and graceful shutdown tests");
}

async function main(): Promise<void> {
    await testRateLimiterAndTrustProxy();
    await testRedisAndMongoLifecycle();
    await testServerStartupSequencing();
    console.log("ALL INFRASTRUCTURE STARTUP TESTS PASSED");
}

main().catch((err) => {
    console.error("Infrastructure test suite failed:", err);
    process.exit(1);
});
