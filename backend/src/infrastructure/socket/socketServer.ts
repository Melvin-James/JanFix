import type { Server as HttpServer } from "node:http";
import { Server as SocketIOServer, type Socket } from "socket.io";
import { env } from "../config/env.ts";
import { socketAuthMiddleware, type SocketAuthenticatedUser } from "./socketAuthMiddleware.ts";
import { checkChatRateLimit } from "./chatRateLimiter.ts";
import { UserRepository } from "../repositories/UserRepository.ts";
import { IssueRepository } from "../repositories/IssueRepository.ts";
import { ProposalRepository } from "../repositories/ProposalRepository.ts";
import { CommunityActivityRegistrationRepository } from "../repositories/CommunityActivityRegistrationRepository.ts";
import { CommunityChatRoomRepository } from "../repositories/CommunityChatRoomRepository.ts";
import { CommunityChatMessageRepository } from "../repositories/CommunityChatMessageRepository.ts";
import { PrivateIssueMemberRepository } from "../repositories/PrivateIssueMemberRepository.ts";
import { PrivateIssueAccessPolicy } from "../../application/services/PrivateIssueAccessPolicy.ts";
import { AuthorizeCommunityChatAccessUseCase } from "../../application/use-cases/chat/AuthorizeCommunityChatAccessUseCase.ts";
import { GetCommunityChatRoomUseCase } from "../../application/use-cases/chat/GetCommunityChatRoomUseCase.ts";
import { SendCommunityChatMessageUseCase } from "../../application/use-cases/chat/SendCommunityChatMessageUseCase.ts";
import ApiError from "../../shared/utils/apiError.ts";
import logger from "../../shared/utils/logger.ts";
import { getUserNotificationRoom } from "./socketConstants.ts";

let ioInstance: SocketIOServer | null = null;

export function getSocketIO(): SocketIOServer | null {
    return ioInstance;
}

export async function closeSocketServer(): Promise<void> {
    if (!ioInstance) {
        return;
    }
    const instance = ioInstance;
    ioInstance = null;
    await new Promise<void>((resolve) => {
        instance.close(() => {
            resolve();
        });
    });
    logger.info("Socket.IO server closed");
}

export function initSocketServer(httpServer: HttpServer): SocketIOServer {
    const io = new SocketIOServer(httpServer, {
        cors: {
            origin: env.CLIENT_URL,
            credentials: true,
        },
    });

    const userRepository = new UserRepository();
    const issueRepository = new IssueRepository();
    const proposalRepository = new ProposalRepository();
    const registrationRepository = new CommunityActivityRegistrationRepository();
    const chatRoomRepository = new CommunityChatRoomRepository();
    const chatMessageRepository = new CommunityChatMessageRepository();
    const privateIssueMemberRepository = new PrivateIssueMemberRepository();
    const privateAccessPolicy = new PrivateIssueAccessPolicy(privateIssueMemberRepository);

    const authorizeChat = new AuthorizeCommunityChatAccessUseCase(
        userRepository,
        issueRepository,
        proposalRepository,
        registrationRepository,
        chatRoomRepository,
        privateAccessPolicy
    );

    const getChatRoomUseCase = new GetCommunityChatRoomUseCase(
        authorizeChat,
        chatRoomRepository,
        registrationRepository
    );

    const sendMessageUseCase = new SendCommunityChatMessageUseCase(
        authorizeChat,
        chatRoomRepository,
        chatMessageRepository
    );

    io.use(socketAuthMiddleware);

    io.on("connection", (socket: Socket) => {
        const authUser = socket.data.user as SocketAuthenticatedUser | undefined;
        if (!authUser?.userId) {
            socket.disconnect(true);
            return;
        }

        // Room membership for user notifications is strictly server-assigned from verified auth context.
        const userRoom = getUserNotificationRoom(authUser.userId);
        void Promise.resolve(socket.join(userRoom)).catch((err: unknown) => {
            logger.warn(
                {
                    userId: authUser.userId,
                    err: err instanceof Error ? err.message : String(err),
                },
                "Failed to join private user notification room"
            );
        });

        socket.on("error", (err: Error) => {
            logger.warn(
                { userId: authUser.userId, err: err.message },
                "Socket connection error"
            );
        });

        socket.on(
            "activity:join",
            async (
                payload: { issueId?: string },
                callback?: (res: { ok: boolean; room?: unknown; error?: string }) => void
            ) => {
                try {
                    if (authUser.activeMode !== "USER") {
                        callback?.({
                            ok: false,
                            error: "Please switch to Citizen mode to access community chat",
                        });
                        return;
                    }

                    const issueId = payload?.issueId;
                    if (!issueId) {
                        callback?.({ ok: false, error: "Activity identifier is required" });
                        return;
                    }

                    const room = await getChatRoomUseCase.execute(
                        issueId,
                        authUser.userId,
                        "JOIN_ROOM"
                    );
                    await socket.join(`activity:${issueId}`);
                    callback?.({ ok: true, room });
                } catch (err: unknown) {
                    const message =
                        err instanceof ApiError ? err.message : "Unable to join activity chat";
                    callback?.({ ok: false, error: message });
                }
            }
        );

        socket.on("activity:leave", async (payload: { issueId?: string }) => {
            const issueId = payload?.issueId;
            if (issueId) {
                await socket.leave(`activity:${issueId}`);
            }
        });

        socket.on(
            "message:send",
            async (
                payload: { issueId?: string; message?: string; clientMessageId?: string },
                callback?: (res: {
                    ok: boolean;
                    ack?: { clientMessageId: string; messageId: string; createdAt: string };
                    error?: { code: string; message: string; clientMessageId?: string };
                }) => void
            ) => {
                const clientMessageId = payload?.clientMessageId || "";
                try {
                    if (authUser.activeMode !== "USER") {
                        const errPayload = {
                            code: "403",
                            message: "Please switch to Citizen mode to access community chat",
                            clientMessageId,
                        };
                        socket.emit("message:error", errPayload);
                        callback?.({ ok: false, error: errPayload });
                        return;
                    }

                    const issueId = payload?.issueId || "";
                    const message = payload?.message || "";

                    const allowed = await checkChatRateLimit(authUser.userId);
                    if (!allowed) {
                        const errPayload = {
                            code: "RATE_LIMITED",
                            message: "You are sending messages too quickly. Please wait a moment.",
                            clientMessageId,
                        };
                        socket.emit("message:error", errPayload);
                        callback?.({ ok: false, error: errPayload });
                        return;
                    }

                    const { message: savedMessage, isDuplicate } = await sendMessageUseCase.execute({
                        issueId,
                        userId: authUser.userId,
                        message,
                        clientMessageId,
                    });

                    if (!isDuplicate) {
                        io.to(`activity:${issueId}`).emit("message:new", savedMessage);
                    }

                    const ack = {
                        clientMessageId: savedMessage.clientMessageId || clientMessageId,
                        messageId: savedMessage.id,
                        createdAt: savedMessage.createdAt,
                    };
                    callback?.({ ok: true, ack });
                } catch (err: unknown) {
                    const code = err instanceof ApiError ? String(err.statusCode) : "SEND_FAILED";
                    const errorMessage =
                        err instanceof ApiError ? err.message : "Failed to send message";
                    const errPayload = {
                        code,
                        message: errorMessage,
                        clientMessageId,
                    };
                    socket.emit("message:error", errPayload);
                    callback?.({ ok: false, error: errPayload });
                }
            }
        );
    });

    ioInstance = io;
    logger.info("Socket.IO server initialized");
    return io;
}
