import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import type { AuthRequest } from "../../shared/types/AuthRequest.ts";
import ApiError from "../../shared/utils/apiError.ts";
import { HttpStatusCode } from "../../shared/enums/HttpStatusCode.ts";

export const privateIssueSearchRateLimit = rateLimit({
    windowMs: 60 * 1000,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    keyGenerator: (req) => {
        const authReq = req as AuthRequest;
        if (authReq.user?.userId) {
            return authReq.user.userId;
        }

        if (!req.ip) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                "Unable to identify client request address for rate limiting."
            );
        }

        return ipKeyGenerator(req.ip);
    },
    message: {
        success: false,
        message: "Too many search requests. Please wait a moment before searching again.",
    },
});
