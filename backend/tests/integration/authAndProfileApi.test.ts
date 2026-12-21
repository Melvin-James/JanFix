import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import {
  connectTestDatabase,
  disconnectTestDatabase,
  deleteTestOwnedDocuments,
} from "../setup/mongoTestHarness.ts";
import app from "../../src/app.ts";
import { UserModel } from "../../src/infrastructure/models/UserModel.ts";
import EmailService from "../../src/infrastructure/services/EmailService.ts";
import GoogleAuthService from "../../src/infrastructure/services/GoogleAuthService.ts";
import { RedisOtpRepository } from "../../src/infrastructure/repositories/RedisOtpRepository.ts";
import { Role } from "../../src/domain/enums/Role.ts";
import { AuthProvider } from "../../src/domain/enums/AuthProvider.ts";
import { AccountStatus } from "../../src/domain/enums/AccountStatus.ts";
import { ApplicationStatus } from "../../src/domain/enums/ApplicationStatus.ts";
import { ProviderStatus } from "../../src/domain/enums/ProviderStatus.ts";
import { ProviderType } from "../../src/domain/enums/ProviderType.ts";
import { hashData } from "../../src/shared/utils/hashUtil.ts";

describe("Auth & Profile HTTP Integration (/api/v1/auth)", () => {
  const createdUserIds: string[] = [];
  const otpStore = new Map<string, string>();
  const sentOtps: Array<{ email: string; otp: string }> = [];

  beforeAll(async () => {
    await connectTestDatabase();
    await UserModel.init();

    vi.spyOn(RedisOtpRepository.prototype, "saveOtp").mockImplementation(
      async (email, otp, purpose) => {
        otpStore.set(`${purpose}:${email}`, otp);
      }
    );
    vi.spyOn(RedisOtpRepository.prototype, "getOtp").mockImplementation(
      async (email, purpose) => otpStore.get(`${purpose}:${email}`) ?? null
    );
    vi.spyOn(RedisOtpRepository.prototype, "deleteOtp").mockImplementation(
      async (email, purpose) => {
        otpStore.delete(`${purpose}:${email}`);
      }
    );
    vi.spyOn(EmailService.prototype, "sendOtpEmail").mockImplementation(async (email, otp) => {
      sentOtps.push({ email, otp });
    });
  });

  afterEach(async () => {
    otpStore.clear();
    sentOtps.length = 0;
    await deleteTestOwnedDocuments([{ model: UserModel, ids: createdUserIds }]);
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await disconnectTestDatabase();
  });

  it("executes full registration -> OTP verification -> login -> /me -> profile update -> password reset -> logout flow", async () => {
    const email = `auth.flow.${Date.now()}@janfix.test`;

    // 1. Reject invalid registration payload
    const badReg = await request(app).post("/api/v1/auth/register").send({
      fullName: "Al",
      email: "bad",
      password: "weak",
      confirmPassword: "mismatch",
    });
    expect(badReg.status).toBe(400);
    expect(badReg.body.success).toBe(false);

    // 2. Register valid citizen
    const regRes = await request(app).post("/api/v1/auth/register").send({
      fullName: "Asha Citizen",
      email,
      password: "Password@1",
      confirmPassword: "Password@1",
    });
    expect(regRes.status).toBe(201);
    expect(regRes.body.success).toBe(true);
    expect(regRes.body.data.email).toBe(email);
    expect(regRes.body.data.isVerified).toBe(false);
    createdUserIds.push(regRes.body.data.id);
    expect(sentOtps).toHaveLength(1);

    // 3. Login before verification fails with 401
    const unverifiedLogin = await request(app).post("/api/v1/auth/login").send({
      email,
      password: "Password@1",
    });
    expect(unverifiedLogin.status).toBe(401);

    // 4. Resend OTP + Verify OTP
    const resendRes = await request(app).post("/api/v1/auth/resend-otp").send({
      email,
      purpose: "VERIFY_ACCOUNT",
    });
    expect(resendRes.status).toBe(200);
    const latestOtp = sentOtps[sentOtps.length - 1]!.otp;

    const badOtpRes = await request(app).post("/api/v1/auth/verify-otp").send({
      email,
      otp: "000000",
    });
    expect(badOtpRes.status).toBe(400);

    const verifyRes = await request(app).post("/api/v1/auth/verify-otp").send({
      email,
      otp: latestOtp,
    });
    expect(verifyRes.status).toBe(200);

    // 5. Duplicate signup returns 409
    const dupRes = await request(app).post("/api/v1/auth/register").send({
      fullName: "Asha Citizen",
      email,
      password: "Password@1",
      confirmPassword: "Password@1",
    });
    expect(dupRes.status).toBe(409);

    // 6. Login sets HTTP-only cookies
    const agent = request.agent(app);
    const loginRes = await agent.post("/api/v1/auth/login").send({
      email,
      password: "Password@1",
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.user.email).toBe(email);
    const setCookies = loginRes.headers["set-cookie"] as unknown as string[] | undefined;
    expect(setCookies?.some((c) => c.startsWith("accessToken="))).toBe(true);
    expect(setCookies?.some((c) => c.startsWith("refreshToken="))).toBe(true);

    // 7. Authenticated /auth/me & profile update
    const meRes = await agent.get("/api/v1/auth/me");
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.fullName).toBe("Asha Citizen");

    const patchRes = await agent.patch("/api/v1/auth/profile").send({
      fullName: "Asha Nair",
    });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.user.fullName).toBe("Asha Nair");

    // 8. Citizen cannot access admin-test
    const adminDenied = await agent.get("/api/v1/auth/admin-test");
    expect(adminDenied.status).toBe(403);

    // 9. Refresh token rotation works, tampered access token fails
    const refreshRes = await agent.post("/api/v1/auth/refresh-token");
    expect(refreshRes.status).toBe(200);

    const refreshCookie = setCookies!.find((c) => c.startsWith("refreshToken="))!;
    const expiredAccess = jwt.sign(
      { userId: regRes.body.data.id, roles: [Role.USER], activeMode: "USER" },
      process.env.JWT_ACCESS_SECRET!,
      { expiresIn: -5 }
    );
    const restoredSession = await request(app)
      .get("/api/v1/auth/me")
      .set("Cookie", [`accessToken=${expiredAccess}`, refreshCookie]);
    expect(restoredSession.status).toBe(200);
    expect(restoredSession.headers["set-cookie"]).toBeDefined();

    const tamperedSession = await request(app)
      .get("/api/v1/auth/me")
      .set("Cookie", ["accessToken=tampered.jwt.token", refreshCookie]);
    expect(tamperedSession.status).toBe(401);

    // 10. Forgot password -> verify reset OTP -> reset password -> login with new password
    await request(app).post("/api/v1/auth/forgot-password").send({ email }).expect(200);
    const resetOtp = sentOtps[sentOtps.length - 1]!.otp;
    const verifyReset = await request(app)
      .post("/api/v1/auth/verify-reset-otp")
      .send({ email, otp: resetOtp })
      .expect(200);
    const resetToken = verifyReset.body.data.resetToken as string;

    await request(app)
      .post("/api/v1/auth/reset-password")
      .send({
        resetToken,
        newPassword: "NewPassword@2",
        confirmPassword: "NewPassword@2",
      })
      .expect(200);

    await request(app)
      .post("/api/v1/auth/login")
      .send({ email, password: "NewPassword@2" })
      .expect(200);

    // 11. Logout clears cookies
    const logoutRes = await agent.post("/api/v1/auth/logout");
    expect(logoutRes.status).toBe(200);
  });

  it("supports Google OAuth login and approved provider mode switching", async () => {
    const ts = Date.now();
    vi.spyOn(GoogleAuthService.prototype, "verifyCredential").mockResolvedValueOnce({
      googleId: `g-${ts}`,
      email: `google.${ts}@janfix.test`,
      fullName: "Google Citizen",
      emailVerified: true,
    });

    const googleRes = await request(app)
      .post("/api/v1/auth/google")
      .send({ credential: "mock-google-token" });
    expect(googleRes.status).toBe(200);
    expect(googleRes.body.data.user.email).toBe(`google.${ts}@janfix.test`);
    createdUserIds.push(googleRes.body.data.user.id);

    // Create approved provider and test switch-mode
    const passHash = await hashData("Password@1", 4);
    const prov = await UserModel.create({
      fullName: "Approved Provider",
      email: `prov.switch.${ts}@janfix.test`,
      password: passHash,
      roles: [Role.USER, Role.SERVICE_PROVIDER],
      activeMode: "USER",
      isVerified: true,
      authProvider: AuthProvider.LOCAL,
      accountStatus: AccountStatus.ACTIVE,
      providerProfile: {
        identity: {
          providerType: ProviderType.INDIVIDUAL,
          providerName: "Kochi Fixers",
          responsiblePersonName: "Ravi",
          address: "MG Road",
          phone: "9876543210",
        },
        documents: {
          identityProof: { key: "k", url: "https://s3/id.pdf", originalName: "id.pdf", mimeType: "application/pdf", size: 100 },
        },
        workPreferences: { categoriesWillingToWork: [] },
        payoutDetails: { accountHolderName: "Ravi", upiId: "ravi@upi" },
        status: {
          applicationStatus: ApplicationStatus.APPROVED,
          providerStatus: ProviderStatus.ACTIVE,
          submittedAt: new Date(),
        },
      },
    });
    createdUserIds.push(prov._id.toString());

    const agent = request.agent(app);
    await agent
      .post("/api/v1/auth/login")
      .send({ email: `prov.switch.${ts}@janfix.test`, password: "Password@1" })
      .expect(200);

    const switchToProvider = await agent
      .post("/api/v1/auth/switch-mode")
      .send({ mode: "SERVICE_PROVIDER" });
    expect(switchToProvider.status).toBe(200);
    expect(switchToProvider.body.data.activeMode).toBe("SERVICE_PROVIDER");

    const switchToUser = await agent.post("/api/v1/auth/switch-mode").send({ mode: "USER" });
    expect(switchToUser.status).toBe(200);
    expect(switchToUser.body.data.activeMode).toBe("USER");
  });
});
