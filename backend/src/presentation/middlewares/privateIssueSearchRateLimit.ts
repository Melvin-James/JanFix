import rateLimit from "express-rate-limit";
import type { AuthRequest } from "../../shared/types/AuthRequest.ts";

export const privateIssueSearchRateLimit = rateLimit({
    windowMs: 60 * 1000,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    keyGenerator: (req) => {
        const authReq = req as AuthRequest;
        return authReq.user?.userId || req.ip || "anonymous";
    },
    message: {
        success: false,
        message: "Too many search requests. Please wait a moment before searching again.",
    },
});
