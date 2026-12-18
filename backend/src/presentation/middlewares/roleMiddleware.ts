import type { Response, NextFunction } from "express";

import { HttpStatusCode } from "../../shared/enums/HttpStatusCode.ts";

import { AppMessages } from "../../shared/constants/messages.ts";

import ApiError from "../../shared/utils/apiError.ts";

import type { AuthRequest } from "../../shared/types/AuthRequest.ts";

import type { Role } from "../../domain/enums/Role.ts";
import { Role as RoleEnum } from "../../domain/enums/Role.ts";
import type { RequestHandler } from "express";

function getAuthenticatedUserOrThrow(req: AuthRequest) {
    if (!req.user) {
        throw new ApiError(HttpStatusCode.UNAUTHORIZED, AppMessages.ERROR.UNAUTHORIZED);
    }
    return req.user;
}

export const authorizeRoles = (

    ...allowedRoles: Role[]

) => {
    return (

        req: AuthRequest,

        _res: Response,

        next: NextFunction

    ): void => {
        const user = getAuthenticatedUserOrThrow(req);

        const hasRequiredRole = user.roles.some(role => allowedRoles.includes(role));

        if (!hasRequiredRole) {
            throw new ApiError(HttpStatusCode.FORBIDDEN, AppMessages.ERROR.FORBIDDEN);
        }

        next();
    };
};

export const forbidRoles = (
    ...forbiddenRoles: Role[]
): RequestHandler => {
    return (req, _res, next) => {
        const user = getAuthenticatedUserOrThrow(req as AuthRequest);

        if (user.roles?.some((role) => forbiddenRoles.includes(role))) {
            return next(new ApiError(HttpStatusCode.FORBIDDEN, AppMessages.ERROR.FORBIDDEN));
        }

        next();
    };
};

/**
 * Enforces regular citizen role access and explicitly blocks ADMIN accounts
 * even when Role.USER is also present in their roles array.
 */
export const requireCitizenRole: RequestHandler = (req, _res, next) => {
    const authReq = req as AuthRequest;
    if (!authReq.user) {
        return next(new ApiError(HttpStatusCode.UNAUTHORIZED, AppMessages.ERROR.UNAUTHORIZED));
    }

    const roles = authReq.user.roles ?? [];
    if (roles.includes(RoleEnum.ADMIN) || !roles.includes(RoleEnum.USER)) {
        return next(new ApiError(HttpStatusCode.FORBIDDEN, AppMessages.ERROR.FORBIDDEN));
    }

    next();
};