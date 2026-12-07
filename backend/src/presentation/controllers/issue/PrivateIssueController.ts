import type { Response } from "express";
import type { AuthRequest } from "../../../shared/types/AuthRequest.ts";
import asyncHandler from "../../../shared/utils/asyncHandler.ts";
import { sendSuccess, sendError } from "../../../shared/response/index.ts";
import { HttpStatusCode } from "../../../shared/enums/HttpStatusCode.ts";
import { AppMessages } from "../../../shared/constants/messages.ts";
import type { SearchPrivateIssueUsersUseCase } from "../../../application/use-cases/issue/SearchPrivateIssueUsersUseCase.ts";
import type { AddPrivateIssueMembersUseCase } from "../../../application/use-cases/issue/AddPrivateIssueMembersUseCase.ts";
import type { GetPrivateIssueMembersUseCase } from "../../../application/use-cases/issue/GetPrivateIssueMembersUseCase.ts";

export class PrivateIssueController {
    constructor(
        private readonly _searchUsersUseCase: SearchPrivateIssueUsersUseCase,
        private readonly _addMembersUseCase: AddPrivateIssueMembersUseCase,
        private readonly _getMembersUseCase: GetPrivateIssueMembersUseCase
    ) {}

    searchUsers = asyncHandler(async (req: AuthRequest, res: Response): Promise<void> => {
        const userId = req.user?.userId;
        if (!userId) {
            sendError(res, AppMessages.ERROR.UNAUTHORIZED, HttpStatusCode.UNAUTHORIZED);
            return;
        }

        const issueId = req.params.issueId as string;
        const q = typeof req.query.q === "string" ? req.query.q : "";

        const users = await this._searchUsersUseCase.execute(issueId, userId, q);
        sendSuccess(res, { users }, undefined, HttpStatusCode.OK, { users });
    });

    addMembers = asyncHandler(async (req: AuthRequest, res: Response): Promise<void> => {
        const userId = req.user?.userId;
        if (!userId) {
            sendError(res, AppMessages.ERROR.UNAUTHORIZED, HttpStatusCode.UNAUTHORIZED);
            return;
        }

        const issueId = req.params.issueId as string;
        const { userIds } = req.body as { userIds: string[] };

        const result = await this._addMembersUseCase.execute(issueId, userId, userIds);
        sendSuccess(res, result, "Members added successfully", HttpStatusCode.OK, { ...result });
    });

    getMembers = asyncHandler(async (req: AuthRequest, res: Response): Promise<void> => {
        const userId = req.user?.userId;
        if (!userId) {
            sendError(res, AppMessages.ERROR.UNAUTHORIZED, HttpStatusCode.UNAUTHORIZED);
            return;
        }

        const issueId = req.params.issueId as string;
        const members = await this._getMembersUseCase.execute(issueId, userId);
        sendSuccess(res, { members }, undefined, HttpStatusCode.OK, { members });
    });
}
