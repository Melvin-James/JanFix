import type { Socket } from "socket.io";
import JwtService from "../services/JwtService.ts";
import { UserRepository } from "../repositories/UserRepository.ts";
import { AccountStatus } from "../../domain/enums/AccountStatus.ts";
import type { AccessTokenPayload } from "../../shared/types/AccessTokenPayload.ts";

const jwtService = new JwtService();
const userRepository = new UserRepository();

export interface SocketAuthenticatedUser {
    userId: string;
    fullName: string;
    roles: string[];
    activeMode: string;
}

function safeDecodeCookieValue(value: string): string {
    try {
        return decodeURIComponent(value);
    } catch {
        return value;
    }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
    const cookies: Record<string, string> = {};
    if (!cookieHeader) return cookies;

    const pairs = cookieHeader.split(";");
    for (const pair of pairs) {
        const idx = pair.indexOf("=");
        if (idx === -1) continue;
        const key = pair.slice(0, idx).trim();
        const val = pair.slice(idx + 1).trim();
        if (key) {
            cookies[key] = safeDecodeCookieValue(val);
        }
    }
    return cookies;
}

export async function socketAuthMiddleware(
    socket: Socket,
    next: (err?: Error) => void
): Promise<void> {
    try {
        const cookies = parseCookies(socket.handshake.headers.cookie);
        const token = cookies.accessToken;

        if (!token) {
            return next(new Error("UNAUTHORIZED"));
        }

        let decoded: AccessTokenPayload;
        try {
            decoded = jwtService.verifyAccessToken(token) as AccessTokenPayload;
        } catch {
            return next(new Error("INVALID_OR_EXPIRED_TOKEN"));
        }

        if (!decoded?.userId) {
            return next(new Error("UNAUTHORIZED"));
        }

        const user = await userRepository.findById(decoded.userId);
        if (!user) {
            return next(new Error("UNAUTHORIZED"));
        }

        if (user.accountStatus === AccountStatus.BLOCKED) {
            return next(new Error("ACCOUNT_BLOCKED"));
        }

        socket.data.user = {
            userId: decoded.userId,
            fullName: user.fullName,
            roles: decoded.roles,
            activeMode: decoded.activeMode ?? "USER",
        } satisfies SocketAuthenticatedUser;

        next();
    } catch {
        next(new Error("UNAUTHORIZED"));
    }
}
