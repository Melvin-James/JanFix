import type { Response } from "express";
import type { AuthRequest } from "../../../shared/types/AuthRequest.ts";
import asyncHandler from "../../../shared/utils/asyncHandler.ts";
import ApiError from "../../../shared/utils/apiError.ts";
import { HttpStatusCode } from "../../../shared/enums/HttpStatusCode.ts";
import { sendSuccess } from "../../../shared/response/index.ts";
import type { IGetPublicMapIssuesUseCase } from "../../../application/use-cases/usecase interfaces/issue/IGetPublicMapIssuesUseCase.ts";
import type { IGetPublicStatsUseCase } from "../../../application/use-cases/usecase interfaces/issue/IGetPublicStatsUseCase.ts";
import { publicMapQuerySchema } from "../../validators/issue/publicMapQueryValidator.ts";

export class PublicIssueController {
    constructor(
        private readonly _getPublicMapIssuesUseCase: IGetPublicMapIssuesUseCase,
        private readonly _getPublicStatsUseCase: IGetPublicStatsUseCase
    ) {}

    getPublicMapIssues = asyncHandler(async (req: AuthRequest, res: Response): Promise<void> => {
        const parsed = publicMapQuerySchema.safeParse(req.query);
        if (!parsed.success) {
            const message = parsed.error.issues?.[0]?.message || "Invalid map query parameters";
            throw new ApiError(HttpStatusCode.BAD_REQUEST, message);
        }

        const result = await this._getPublicMapIssuesUseCase.execute({
            limit: parsed.data.limit,
            statusGroup: parsed.data.statusGroup,
            category: parsed.data.category,
        });

        sendSuccess(res, result, undefined, HttpStatusCode.OK, {
            issues: result.issues,
            summary: result.summary,
            totalMatching: result.totalMatching,
        });
    });

    getPublicStats = asyncHandler(async (_req: AuthRequest, res: Response): Promise<void> => {
        const stats = await this._getPublicStatsUseCase.execute();

        sendSuccess(res, stats, undefined, HttpStatusCode.OK, {
            stats,
        });
    });
}
