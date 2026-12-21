import { describe, it, expect, vi, beforeEach } from "vitest";
import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import JwtService from "../../../src/infrastructure/services/JwtService.ts";
import { UserRepository } from "../../../src/infrastructure/repositories/UserRepository.ts";
import {
  authenticate,
  optionalAuthenticate,
  requireMode,
  requireActiveProvider,
} from "../../../src/presentation/middlewares/authMiddleware.ts";
import {
  authorizeRoles,
  forbidRoles,
  requireCitizenRole,
} from "../../../src/presentation/middlewares/roleMiddleware.ts";
import { requireActiveMode } from "../../../src/presentation/middlewares/activeModeMiddleware.ts";
import validate from "../../../src/presentation/middlewares/validate.ts";
import errorMiddleware from "../../../src/presentation/middlewares/errorMiddleware.ts";
import ApiError from "../../../src/shared/utils/apiError.ts";
import { Role } from "../../../src/domain/enums/Role.ts";
import { AccountStatus } from "../../../src/domain/enums/AccountStatus.ts";
import { ApplicationStatus } from "../../../src/domain/enums/ApplicationStatus.ts";
import { ProviderStatus } from "../../../src/domain/enums/ProviderStatus.ts";
import { ProviderType } from "../../../src/domain/enums/ProviderType.ts";
import { AuthProvider } from "../../../src/domain/enums/AuthProvider.ts";
import type { User } from "../../../src/domain/entities/User.ts";
import type { AuthRequest } from "../../../src/shared/types/AuthRequest.ts";

function makeMockRes() {
  let statusCode = 200;
  let jsonBody: Record<string, unknown> = {};
  const clearedCookies: string[] = [];
  const res = {
    headersSent: false,
    clearCookie: vi.fn((name: string) => {
      clearedCookies.push(name);
      return res;
    }),
    status: vi.fn((code: number) => {
      statusCode = code;
      return res;
    }),
    json: vi.fn((body: Record<string, unknown>) => {
      jsonBody = body;
      return res;
    }),
  } as unknown as Response;
  return {
    res,
    getStatus: () => statusCode,
    getBody: () => jsonBody,
    clearedCookies,
  };
}

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: "507f1f77bcf86cd799439011",
    fullName: "Test User",
    email: "test@example.com",
    roles: [Role.USER],
    activeMode: "USER",
    isVerified: true,
    authProvider: AuthProvider.LOCAL,
    accountStatus: AccountStatus.ACTIVE,
    ...overrides,
  };
}

async function runMiddleware(
  mw: (req: Request, res: Response, next: NextFunction) => unknown,
  req: Request,
  res: Response
): Promise<unknown> {
  return await new Promise((resolve) => {
    const next: NextFunction = (err?: unknown) => resolve(err);
    Promise.resolve()
      .then(() => mw(req, res, next))
      .catch(resolve);
  });
}

describe("Authentication & Provider Gate Middlewares", () => {
  const jwtService = new JwtService();

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects missing or tampered cookies and clears cookies on invalid token", async () => {
    const { res, clearedCookies } = makeMockRes();
    const reqNoToken = { cookies: {} } as unknown as Request;
    const err1 = await runMiddleware(authenticate, reqNoToken, res);
    expect(err1).toBeInstanceOf(ApiError);
    expect((err1 as ApiError).statusCode).toBe(401);

    const reqBadToken = { cookies: { accessToken: "tampered.jwt.token" } } as unknown as Request;
    const err2 = await runMiddleware(authenticate, reqBadToken, res);
    expect(err2).toBeInstanceOf(ApiError);
    expect((err2 as ApiError).statusCode).toBe(401);
    expect(clearedCookies).toEqual(["accessToken", "refreshToken"]);
  });

  it("rejects blocked user and clears auth cookies", async () => {
    const token = jwtService.generateAccessToken("u-1", [Role.USER], "USER");
    vi.spyOn(UserRepository.prototype, "findById").mockResolvedValue(
      makeUser({ id: "u-1", accountStatus: AccountStatus.BLOCKED })
    );

    const { res, clearedCookies } = makeMockRes();
    const req = { cookies: { accessToken: token } } as unknown as Request;
    const err = await runMiddleware(authenticate, req, res);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).statusCode).toBe(403);
    expect(clearedCookies).toEqual(["accessToken", "refreshToken"]);
  });

  it("revalidates SERVICE_PROVIDER approval and non-blocked status from database", async () => {
    const token = jwtService.generateAccessToken("p-1", [Role.USER, Role.SERVICE_PROVIDER], "SERVICE_PROVIDER");
    vi.spyOn(UserRepository.prototype, "findById").mockResolvedValue(
      makeUser({
        id: "p-1",
        roles: [Role.USER, Role.SERVICE_PROVIDER],
        providerProfile: {
          identity: {
            providerType: ProviderType.INDIVIDUAL,
            providerName: "CleanCo",
            responsiblePersonName: "Ravi",
            address: "Road 1",
            phone: "9876543210",
          },
          documents: { identityProof: { key: "k", url: "u", originalName: "id", mimeType: "image/png", size: 10 } },
          workPreferences: { categoriesWillingToWork: [] },
          status: { applicationStatus: ApplicationStatus.REJECTED, submittedAt: new Date() },
        },
      })
    );

    const { res } = makeMockRes();
    const req = { cookies: { accessToken: token } } as unknown as Request;
    const err = await runMiddleware(authenticate, req, res);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).statusCode).toBe(403);
  });

  it("populates req.user on valid token and ignores bad token in optionalAuthenticate", async () => {
    const token = jwtService.generateAccessToken("u-1", [Role.USER], "USER");
    vi.spyOn(UserRepository.prototype, "findById").mockResolvedValue(makeUser({ id: "u-1" }));

    const { res } = makeMockRes();
    const req = { cookies: { accessToken: token } } as unknown as Request;
    const err = await runMiddleware(authenticate, req, res);
    expect(err).toBeUndefined();
    expect(req.user).toEqual({ userId: "u-1", roles: [Role.USER], activeMode: "USER" });

    const optReq = { cookies: { accessToken: "broken" } } as unknown as Request;
    const optErr = await runMiddleware(optionalAuthenticate, optReq, res);
    expect(optErr).toBeUndefined();
    expect(optReq.user).toBeUndefined();
  });

  it("enforces requireMode and requireActiveProvider payout completeness", async () => {
    const { res } = makeMockRes();
    const req = { user: { userId: "p-1", roles: [Role.USER], activeMode: "USER" } } as unknown as Request;
    const modeErr = await runMiddleware(requireMode("SERVICE_PROVIDER"), req, res);
    expect((modeErr as ApiError).statusCode).toBe(403);

    vi.spyOn(UserRepository.prototype, "findById").mockResolvedValue(
      makeUser({
        id: "p-1",
        providerProfile: {
          identity: {
            providerType: ProviderType.INDIVIDUAL,
            providerName: "CleanCo",
            responsiblePersonName: "Ravi",
            address: "Road 1",
            phone: "9876543210",
          },
          documents: { identityProof: { key: "k", url: "u", originalName: "id", mimeType: "image/png", size: 10 } },
          workPreferences: { categoriesWillingToWork: [] },
          status: {
            applicationStatus: ApplicationStatus.APPROVED,
            providerStatus: ProviderStatus.ACTIVE,
            submittedAt: new Date(),
          },
        },
      })
    );

    const noPayoutErr = await runMiddleware(requireActiveProvider, req, res);
    expect((noPayoutErr as ApiError).statusCode).toBe(403);
    expect((noPayoutErr as ApiError).message).toMatch(/payout details/i);
  });
});

describe("Role, Mode, Validation & Error Middlewares", () => {
  it("enforces authorizeRoles, forbidRoles, requireCitizenRole, and requireActiveMode", async () => {
    const { res } = makeMockRes();
    const dualAdminReq = {
      user: { userId: "a-1", roles: [Role.USER, Role.ADMIN], activeMode: "USER" },
    } as unknown as AuthRequest;

    expect(((await runMiddleware(authorizeRoles(Role.ADMIN), dualAdminReq, res)) as undefined)).toBeUndefined();
    expect(((await runMiddleware(authorizeRoles(Role.SERVICE_PROVIDER), dualAdminReq, res)) as ApiError).statusCode).toBe(403);
    expect(((await runMiddleware(forbidRoles(Role.ADMIN), dualAdminReq, res)) as ApiError).statusCode).toBe(403);
    expect(((await runMiddleware(requireCitizenRole, dualAdminReq, res)) as ApiError).statusCode).toBe(403);
    expect(((await runMiddleware(requireActiveMode("USER"), dualAdminReq, res)) as ApiError).statusCode).toBe(403);

    const citizenReq = {
      user: { userId: "u-1", roles: [Role.USER], activeMode: "USER" },
    } as unknown as AuthRequest;
    expect(await runMiddleware(requireCitizenRole, citizenReq, res)).toBeUndefined();
    expect(await runMiddleware(requireActiveMode("USER"), citizenReq, res)).toBeUndefined();
    expect(((await runMiddleware(requireActiveMode("SERVICE_PROVIDER"), citizenReq, res)) as ApiError).statusCode).toBe(403);
  });

  it("validates and transforms request body via validate() and maps errors via errorMiddleware()", () => {
    const schema = z.object({ name: z.string().trim().min(2) });
    const mw = validate(schema);
    const req = { body: { name: "  Clean  " } } as Request;
    const { res, getStatus, getBody } = makeMockRes();
    let capturedErr: unknown;

    mw(req, res, (err?: unknown) => {
      capturedErr = err;
    });
    expect(capturedErr).toBeUndefined();
    expect(req.body.name).toBe("Clean");

    const badReq = { body: { name: " " } } as Request;
    mw(badReq, res, (err?: unknown) => {
      capturedErr = err;
    });
    expect(capturedErr).toBeInstanceOf(ApiError);
    expect((capturedErr as ApiError).statusCode).toBe(400);

    errorMiddleware(
      new ApiError(422, "Unprocessable"),
      { method: "POST", originalUrl: "/test" } as Request,
      res,
      vi.fn()
    );
    expect(getStatus()).toBe(422);
    expect(getBody()).toEqual({ success: false, message: "Unprocessable" });

    errorMiddleware(
      new Error("Secret DB connection string leaked"),
      { method: "GET", originalUrl: "/test" } as Request,
      res,
      vi.fn()
    );
    expect(getStatus()).toBe(500);
    expect(getBody().message).not.toContain("Secret DB");
  });
});
