import http from "node:http";
import { env } from "./infrastructure/config/env.ts";
import redisClient from "./infrastructure/config/redis.ts";
import app from "./app.ts";
import connectDB from "./infrastructure/database/db.ts";
import logger from "./shared/utils/logger.ts";
import { initSocketServer } from "./infrastructure/socket/socketServer.ts";
import { startNotificationOutboxWorker } from "./application/services/NotificationOutboxService.ts";
import { startDelayedWorkDetectorWorker } from "./application/services/DelayedWorkDetectorService.ts";

const PORT = env.PORT || 5000;

connectDB();

redisClient.connect()
  .then(() => {
    logger.info("Redis Connected");
  })
  .catch((error) => {
    logger.error({ err: error }, "Redis connection failed");
  });

const httpServer = http.createServer(app);
initSocketServer(httpServer);
startNotificationOutboxWorker();
startDelayedWorkDetectorWorker();

httpServer.listen(PORT, () => {
  logger.info({ port: PORT }, `Server running on port ${PORT}`);
});
