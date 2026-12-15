import http from "node:http";
import { env } from "./infrastructure/config/env.ts";
import { connectRedis, disconnectRedis } from "./infrastructure/config/redis.ts";
import app from "./app.ts";
import connectDB, { disconnectDB } from "./infrastructure/database/db.ts";
import logger from "./shared/utils/logger.ts";
import { closeSocketServer, initSocketServer } from "./infrastructure/socket/socketServer.ts";
import { startNotificationOutboxWorker } from "./application/services/NotificationOutboxService.ts";
import { startDelayedWorkDetectorWorker } from "./application/services/DelayedWorkDetectorService.ts";

const PORT = env.PORT;
const SHUTDOWN_TIMEOUT_MS = 10_000;

let httpServer: http.Server | null = null;
let notificationOutboxTimer: NodeJS.Timeout | null = null;
let delayedWorkDetectorTimer: NodeJS.Timeout | null = null;
let isShuttingDown = false;

function listenHttpServer(server: http.Server, port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const onError = (error: Error) => {
      server.off("listening", onListening);
      reject(error);
    };
    const onListening = () => {
      server.off("error", onError);
      resolve();
    };

    server.once("error", onError);
    server.once("listening", onListening);
    server.listen(port);
  });
}

async function cleanupResources(): Promise<void> {
  if (notificationOutboxTimer) {
    clearInterval(notificationOutboxTimer);
    notificationOutboxTimer = null;
  }
  if (delayedWorkDetectorTimer) {
    clearInterval(delayedWorkDetectorTimer);
    delayedWorkDetectorTimer = null;
  }

  await closeSocketServer().catch((err: unknown) => {
    logger.error({ err }, "Failed closing Socket.IO server during shutdown");
  });

  if (httpServer && httpServer.listening) {
    await new Promise<void>((resolve) => {
      httpServer?.close((err) => {
        if (err) {
          logger.error({ err }, "Failed closing HTTP server during shutdown");
        }
        resolve();
      });
    });
  }
  httpServer = null;

  await disconnectRedis().catch((err: unknown) => {
    logger.error({ err }, "Failed disconnecting Redis during shutdown");
  });

  await disconnectDB().catch((err: unknown) => {
    logger.error({ err }, "Failed disconnecting MongoDB during shutdown");
  });
}

async function shutdown(reason: string, exitCode: number): Promise<void> {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;

  logger.info({ reason, exitCode }, "Shutting down JanFix backend");

  const forceExitTimer = setTimeout(() => {
    logger.error("Forced shutdown after timeout");
    process.exit(exitCode || 1);
  }, SHUTDOWN_TIMEOUT_MS);
  forceExitTimer.unref();

  await cleanupResources();
  clearTimeout(forceExitTimer);
  process.exit(exitCode);
}

process.once("SIGINT", () => {
  void shutdown("SIGINT", 0);
});

process.once("SIGTERM", () => {
  void shutdown("SIGTERM", 0);
});

process.on("unhandledRejection", (reason: unknown) => {
  logger.error({ err: reason }, "Unhandled promise rejection");
  void shutdown("unhandledRejection", 1);
});

process.on("uncaughtException", (error: Error) => {
  logger.error({ err: error }, "Uncaught exception");
  void shutdown("uncaughtException", 1);
});

async function startServer(): Promise<void> {
  try {
    await connectDB();

    const redisConnected = await connectRedis();

    httpServer = http.createServer(app);
    await listenHttpServer(httpServer, PORT);

    initSocketServer(httpServer);
    notificationOutboxTimer = startNotificationOutboxWorker();
    delayedWorkDetectorTimer = startDelayedWorkDetectorWorker();

    logger.info(
      { port: PORT, redisConnected },
      `Server running on port ${PORT}`
    );
  } catch (error: unknown) {
    logger.error({ err: error }, "Fatal backend startup failure; cleaning up");
    await cleanupResources();
    process.exit(1);
  }
}

void startServer();
