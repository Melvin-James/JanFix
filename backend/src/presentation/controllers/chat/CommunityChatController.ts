import type { Response } from "express";
import type { AuthRequest } from "../../../shared/types/AuthRequest.ts";
import asyncHandler from "../../../shared/utils/asyncHandler.ts";
import { sendSuccess, sendError } from "../../../shared/response/index.ts";
import { HttpStatusCode } from "../../../shared/enums/HttpStatusCode.ts";
import { AppMessages } from "../../../shared/constants/messages.ts";
import type { GetCommunityChatRoomUseCase } from "../../../application/use-cases/chat/GetCommunityChatRoomUseCase.ts";
import type { GetCommunityChatMessagesUseCase } from "../../../application/use-cases/chat/GetCommunityChatMessagesUseCase.ts";

export class CommunityChatController {
    constructor(
        private readonly _getChatRoomUseCase: GetCommunityChatRoomUseCase,
        private readonly _getChatMessagesUseCase: GetCommunityChatMessagesUseCase
    ) {}

    getChatRoom = asyncHandler(async (req: AuthRequest, res: Response): Promise<void> => {
        const userId = req.user?.userId;
        if (!userId) {
            sendError(res, AppMessages.ERROR.UNAUTHORIZED, HttpStatusCode.UNAUTHORIZED);
            return;
        }

        const issueId = req.params.issueId as string;
        const room = await this._getChatRoomUseCase.execute(issueId, userId, "READ_HISTORY");

        sendSuccess(res, room, undefined, HttpStatusCode.OK, { room });
    });

    getMessages = asyncHandler(async (req: AuthRequest, res: Response): Promise<void> => {
        const userId = req.user?.userId;
        if (!userId) {
            sendError(res, AppMessages.ERROR.UNAUTHORIZED, HttpStatusCode.UNAUTHORIZED);
            return;
        }

        const issueId = req.params.issueId as string;
        const beforeCreatedAt =
            typeof req.query.beforeCreatedAt === "string" ? req.query.beforeCreatedAt : undefined;
        const beforeId = typeof req.query.beforeId === "string" ? req.query.beforeId : undefined;
        const limit =
            typeof req.query.limit === "string" ? Number.parseInt(req.query.limit, 10) : undefined;

        const result = await this._getChatMessagesUseCase.execute(issueId, userId, {
            beforeCreatedAt,
            beforeId,
            limit: Number.isFinite(limit) ? limit : undefined,
        });

        sendSuccess(res, result, undefined, HttpStatusCode.OK, { ...result });
    });
}
