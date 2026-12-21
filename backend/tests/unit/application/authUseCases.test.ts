import { describe, it, expect } from "vitest";
import jwt from "jsonwebtoken";
import { RegisterUserUseCase } from "../../../src/application/use-cases/auth/RegisterUserUseCase.ts";
import { VerifyOtpUseCase } from "../../../src/application/use-cases/auth/VerifyOtpUseCase.ts";
import { ResendOtpUseCase } from "../../../src/application/use-cases/auth/ResendOtpUseCase.ts";
import { LoginUseCase } from "../../../src/application/use-cases/auth/LoginUseCase.ts";
import { GoogleAuthUseCase } from "../../../src/application/use-cases/auth/GoogleAuthUseCase.ts";
import { RefreshTokenUseCase } from "../../../src/application/use-cases/auth/RefreshTokenUseCase.ts";
import { GetCurrentSessionUseCase } from "../../../src/application/use-cases/auth/GetCurrentSessionUseCase.ts";
import { ForgotPasswordUseCase } from "../../../src/application/use-cases/auth/ForgotPasswordUseCase.ts";
import { VerifyResetOtpUseCase } from "../../../src/application/use-cases/auth/VerifyResetOtpUseCase.ts";
import { ResetPasswordUseCase } from "../../../src/application/use-cases/auth/ResetPasswordUseCase.ts";
import { SwitchModeUseCase } from "../../../src/application/use-cases/auth/SwitchModeUseCase.ts";
import { UpdateUserProfileUseCase } from "../../../src/application/use-cases/auth/UpdateUserProfileUseCase.ts";
import JwtService from "../../../src/infrastructure/services/JwtService.ts";
import { hashData, compareData } from "../../../src/shared/utils/hashUtil.ts";
import type { IUserRepository } from "../../../src/domain/interface/IUserRepository.ts";
import type { IOtpRepository } from "../../../src/domain/interface/IOtpRepository.ts";
import type { IEmailService } from "../../../src/domain/interface/IEmailService.ts";
import type { User } from "../../../src/domain/entities/User.ts";
import { Role } from "../../../src/domain/enums/Role.ts";
import { AuthProvider } from "../../../src/domain/enums/AuthProvider.ts";
import { AccountStatus } from "../../../src/domain/enums/AccountStatus.ts";
import { ApplicationStatus } from "../../../src/domain/enums/ApplicationStatus.ts";
import { ProviderStatus } from "../../../src/domain/enums/ProviderStatus.ts";
import { ProviderType } from "../../../src/domain/enums/ProviderType.ts";
import { OtpPurpose } from "../../../src/domain/enums/OtpPurpose.ts";
import ApiError from "../../../src/shared/utils/apiError.ts";

function createInMemoryRepos(initialUsers: User[] = []) {
  const users = new Map<string, User>(initialUsers.map((u) => [u.id!, structuredClone(u)]));
  const otps = new Map<string, string>();
  let seq = 1;

  const userRepo: IUserRepository = {
    create: async (data) => {
      const id = data.id ?? `user-${seq++}`;
      const created: User = { ...(data as User), id };
      users.set(id, structuredClone(created));
      return structuredClone(created);
    },
    findByEmail: async (email) => {
      const found = Array.from(users.values()).find((u) => u.email === email);
      return found ? structuredClone(found) : null;
    },
    findById: async (id) => {
      const found = users.get(id);
      return found ? structuredClone(found) : null;
    },
    findByIds: async (ids) => ids.map((id) => users.get(id)).filter((u): u is User => Boolean(u)),
    updateUser: async (user) => {
      if (!user.id || !users.has(user.id)) throw new Error("User not found");
      users.set(user.id, structuredClone(user));
      return structuredClone(user);
    },
    findUsersWithProviderApplications: async () => [],
    findApprovedServiceProviders: async () => [],
    findUsersForManagement: async () => [],
    findPaginatedProviderApplications: async () => ({
      items: [],
      pagination: { page: 1, pageSize: 10, totalItems: 0, totalPages: 1 },
    }),
    findPaginatedServiceProviders: async () => ({
      items: [],
      pagination: { page: 1, pageSize: 10, totalItems: 0, totalPages: 1 },
    }),
    findPaginatedUsersForManagement: async () => ({
      items: [],
      pagination: { page: 1, pageSize: 10, totalItems: 0, totalPages: 1 },
    }),
    findAdminIds: async () => [],
  };

  const otpRepo: IOtpRepository = {
    saveOtp: async (email, otp, purpose) => {
      otps.set(`${purpose}:${email}`, otp);
    },
    getOtp: async (email, purpose) => otps.get(`${purpose}:${email}`) ?? null,
    deleteOtp: async (email, purpose) => {
      otps.delete(`${purpose}:${email}`);
    },
  };

  const sentEmails: Array<{ email: string; otp: string }> = [];
  const emailService: IEmailService = {
    sendOtpEmail: async (email, otp) => {
      sentEmails.push({ email, otp });
    },
  };

  return { users, otps, sentEmails, userRepo, otpRepo, emailService };
}

describe("Registration, OTP Verification & Resend Flow", () => {
  it("registers a new user, hashes password/OTP, verifies OTP, and blocks duplicate verified signup", async () => {
    const { users, otps, sentEmails, userRepo, otpRepo, emailService } = createInMemoryRepos();
    const registerUC = new RegisterUserUseCase(userRepo, otpRepo, emailService);
    const verifyUC = new VerifyOtpUseCase(userRepo, otpRepo);

    const created = await registerUC.execute({
      fullName: "Asha Citizen",
      email: "asha@example.com",
      password: "Password@1",
      confirmPassword: "Password@1",
    });

    expect(created.email).toBe("asha@example.com");
    expect(created.isVerified).toBe(false);
    expect(sentEmails).toHaveLength(1);
    const otp = sentEmails[0]!.otp;

    const storedUser = Array.from(users.values())[0]!;
    expect(storedUser.password).not.toBe("Password@1");
    expect(await compareData("Password@1", storedUser.password!)).toBe(true);
    expect(otps.get(`${OtpPurpose.VERIFY_ACCOUNT}:asha@example.com`)).not.toBe(otp);

    await expect(verifyUC.execute({ email: "asha@example.com", otp: "000000" })).rejects.toMatchObject({
      statusCode: 400,
    });

    await verifyUC.execute({ email: "asha@example.com", otp });
    expect((await userRepo.findByEmail("asha@example.com"))?.isVerified).toBe(true);
    expect(otps.has(`${OtpPurpose.VERIFY_ACCOUNT}:asha@example.com`)).toBe(false);

    await expect(
      registerUC.execute({
        fullName: "Asha Citizen",
        email: "asha@example.com",
        password: "Password@1",
        confirmPassword: "Password@1",
      })
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it("updates unverified user on retry and validates ResendOtp rules", async () => {
    const { userRepo, otpRepo, emailService, sentEmails } = createInMemoryRepos([
      {
        id: "u-unverified",
        fullName: "Old Name",
        email: "retry@example.com",
        password: "old",
        roles: [Role.USER],
        activeMode: "USER",
        isVerified: false,
        authProvider: AuthProvider.LOCAL,
        accountStatus: AccountStatus.ACTIVE,
      },
      {
        id: "u-google",
        fullName: "Google User",
        email: "g@example.com",
        roles: [Role.USER],
        activeMode: "USER",
        isVerified: true,
        authProvider: AuthProvider.GOOGLE,
        accountStatus: AccountStatus.ACTIVE,
      },
    ]);

    const registerUC = new RegisterUserUseCase(userRepo, otpRepo, emailService);
    const updated = await registerUC.execute({
      fullName: "New Name",
      email: "retry@example.com",
      password: "Password@2",
      confirmPassword: "Password@2",
    });
    expect(updated.fullName).toBe("New Name");

    const resendUC = new ResendOtpUseCase(userRepo, otpRepo, emailService);
    await resendUC.execute({ email: "retry@example.com", purpose: OtpPurpose.VERIFY_ACCOUNT });
    expect(sentEmails).toHaveLength(2);

    await expect(
      resendUC.execute({ email: "g@example.com", purpose: OtpPurpose.RESET_PASSWORD })
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("maps email transport errors during registration to 500", async () => {
    const { userRepo, otpRepo } = createInMemoryRepos();
    const failingEmail: IEmailService = {
      sendOtpEmail: async () => {
        throw new Error("SMTP timeout");
      },
    };
    const registerUC = new RegisterUserUseCase(userRepo, otpRepo, failingEmail);
    await expect(
      registerUC.execute({
        fullName: "Test User",
        email: "fail@example.com",
        password: "Password@1",
        confirmPassword: "Password@1",
      })
    ).rejects.toMatchObject({ statusCode: 500 });
  });
});

describe("Login, Google Auth, Refresh & Session Resolution", () => {
  const jwtService = new JwtService();

  it("logs in verified user, downgrades revoked SERVICE_PROVIDER mode to USER, and rejects blocked/unverified users", async () => {
    const passwordHash = await hashData("Password@1", 4);
    const { userRepo } = createInMemoryRepos([
      {
        id: "u-1",
        fullName: "Revoked Provider",
        email: "prov@example.com",
        password: passwordHash,
        roles: [Role.USER, Role.SERVICE_PROVIDER],
        activeMode: "SERVICE_PROVIDER",
        isVerified: true,
        authProvider: AuthProvider.LOCAL,
        accountStatus: AccountStatus.ACTIVE,
        providerProfile: {
          identity: {
            providerType: ProviderType.INDIVIDUAL,
            providerName: "Prov",
            responsiblePersonName: "Prov",
            address: "Addr",
            phone: "9876543210",
          },
          documents: { identityProof: { key: "k", url: "u", originalName: "id", mimeType: "image/png", size: 10 } },
          workPreferences: { categoriesWillingToWork: [] },
          status: {
            applicationStatus: ApplicationStatus.APPROVED,
            providerStatus: ProviderStatus.BLOCKED,
            submittedAt: new Date(),
          },
        },
      },
      {
        id: "u-blocked",
        fullName: "Blocked",
        email: "blocked@example.com",
        password: passwordHash,
        roles: [Role.USER],
        activeMode: "USER",
        isVerified: true,
        authProvider: AuthProvider.LOCAL,
        accountStatus: AccountStatus.BLOCKED,
      },
    ]);

    const loginUC = new LoginUseCase(userRepo, jwtService);
    const loginResult = await loginUC.execute({ email: "prov@example.com", password: "Password@1" });
    expect(loginResult.user.activeMode).toBe("USER");
    expect(jwtService.verifyAccessToken(loginResult.accessToken).activeMode).toBe("USER");

    await expect(loginUC.execute({ email: "prov@example.com", password: "WrongPassword" })).rejects.toMatchObject({
      statusCode: 401,
    });
    await expect(loginUC.execute({ email: "blocked@example.com", password: "Password@1" })).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("handles Google OAuth signup, local account conflict, and unverified email rejection", async () => {
    const { userRepo } = createInMemoryRepos([
      {
        id: "u-local",
        fullName: "Local",
        email: "local@example.com",
        password: "hash",
        roles: [Role.USER],
        activeMode: "USER",
        isVerified: true,
        authProvider: AuthProvider.LOCAL,
        accountStatus: AccountStatus.ACTIVE,
      },
    ]);
    const googleUC = new GoogleAuthUseCase(userRepo, jwtService);

    await expect(
      googleUC.execute({
        googleId: "g-1",
        email: "unverified@gmail.com",
        fullName: "Unverified",
        emailVerified: false,
      })
    ).rejects.toMatchObject({ statusCode: 401 });

    await expect(
      googleUC.execute({
        googleId: "g-2",
        email: "local@example.com",
        fullName: "Local",
        emailVerified: true,
      })
    ).rejects.toMatchObject({ statusCode: 409 });

    const created = await googleUC.execute({
      googleId: "g-3",
      email: "newgoogle@gmail.com",
      fullName: "New Google",
      emailVerified: true,
    });
    expect(created.user.email).toBe("newgoogle@gmail.com");
    const persistedGoogleUser = await userRepo.findByEmail("newgoogle@gmail.com");
    expect(persistedGoogleUser?.authProvider).toBe(AuthProvider.GOOGLE);
    expect(persistedGoogleUser?.googleId).toBe("g-3");
  });

  it("restores session on expired access token + valid refresh token, and rejects tampered access tokens", async () => {
    const { userRepo } = createInMemoryRepos([
      {
        id: "u-1",
        fullName: "Session User",
        email: "sess@example.com",
        roles: [Role.USER],
        activeMode: "USER",
        isVerified: true,
        authProvider: AuthProvider.LOCAL,
        accountStatus: AccountStatus.ACTIVE,
      },
    ]);

    const sessionUC = new GetCurrentSessionUseCase(jwtService, userRepo);
    const refreshUC = new RefreshTokenUseCase(jwtService, userRepo);

    const refreshToken = jwtService.generateRefreshToken("u-1");
    const expiredAccess = jwt.sign(
      { userId: "u-1", roles: [Role.USER], activeMode: "USER" },
      process.env.JWT_ACCESS_SECRET!,
      { expiresIn: -5 }
    );

    const restored = await sessionUC.execute(expiredAccess, refreshToken);
    expect(restored.user.id).toBe("u-1");
    expect(restored.newAccessToken).toBeTruthy();

    await expect(sessionUC.execute("tampered.token.value", refreshToken)).rejects.toBeInstanceOf(ApiError);
    await expect(refreshUC.execute("invalid-refresh")).rejects.toMatchObject({ statusCode: 401 });
  });
});

describe("Password Reset, Mode Switch & Profile Update", () => {
  const jwtService = new JwtService();

  it("completes forgot-password -> verify-reset-otp -> reset-password flow and updates password hash", async () => {
    const oldHash = await hashData("OldPass@1", 4);
    const { userRepo, otpRepo, emailService, sentEmails } = createInMemoryRepos([
      {
        id: "u-1",
        fullName: "Reset User",
        email: "reset@example.com",
        password: oldHash,
        roles: [Role.USER],
        activeMode: "USER",
        isVerified: true,
        authProvider: AuthProvider.LOCAL,
        accountStatus: AccountStatus.ACTIVE,
      },
    ]);

    const forgotUC = new ForgotPasswordUseCase(userRepo, otpRepo, emailService);
    const verifyResetUC = new VerifyResetOtpUseCase(userRepo, otpRepo, jwtService);
    const resetUC = new ResetPasswordUseCase(userRepo, jwtService);

    await forgotUC.execute({ email: "reset@example.com" });
    expect(sentEmails).toHaveLength(1);
    const resetToken = await verifyResetUC.execute({
      email: "reset@example.com",
      otp: sentEmails[0]!.otp,
    });
    expect(jwtService.verifyResetToken(resetToken)).toBe("u-1");

    await resetUC.execute({ resetToken, newPassword: "NewPass@2", confirmPassword: "NewPass@2" });
    const updatedUser = await userRepo.findById("u-1");
    expect(await compareData("NewPass@2", updatedUser!.password!)).toBe(true);
  });

  it("switches modes only for approved providers and updates profile fullName", async () => {
    const { userRepo } = createInMemoryRepos([
      {
        id: "u-citizen",
        fullName: "Citizen",
        email: "cit@example.com",
        roles: [Role.USER],
        activeMode: "USER",
        isVerified: true,
        authProvider: AuthProvider.LOCAL,
        accountStatus: AccountStatus.ACTIVE,
      },
      {
        id: "u-prov",
        fullName: "Provider",
        email: "p@example.com",
        roles: [Role.USER, Role.SERVICE_PROVIDER],
        activeMode: "USER",
        isVerified: true,
        authProvider: AuthProvider.LOCAL,
        accountStatus: AccountStatus.ACTIVE,
        providerProfile: {
          identity: {
            providerType: ProviderType.INDIVIDUAL,
            providerName: "FixIt",
            responsiblePersonName: "Ravi",
            address: "Road 1",
            phone: "9876543210",
          },
          documents: { identityProof: { key: "k", url: "u", originalName: "id", mimeType: "image/png", size: 10 } },
          workPreferences: { categoriesWillingToWork: [] },
          payoutDetails: { accountHolderName: "Ravi", upiId: "ravi@upi", submittedAt: new Date() },
          status: {
            applicationStatus: ApplicationStatus.APPROVED,
            providerStatus: ProviderStatus.ACTIVE,
            submittedAt: new Date(),
          },
        },
      },
    ]);

    const switchUC = new SwitchModeUseCase(userRepo, jwtService);
    await expect(switchUC.execute("u-citizen", "SERVICE_PROVIDER")).rejects.toMatchObject({
      statusCode: 403,
    });

    const switched = await switchUC.execute("u-prov", "SERVICE_PROVIDER");
    expect(switched.activeMode).toBe("SERVICE_PROVIDER");
    expect(switched.isActivated).toBe(true);

    const profileUC = new UpdateUserProfileUseCase(userRepo);
    const updated = await profileUC.execute("u-citizen", { fullName: "  Updated Citizen  " });
    expect(updated.fullName).toBe("Updated Citizen");
    await expect(profileUC.execute("u-citizen", { fullName: "   " })).rejects.toMatchObject({
      statusCode: 400,
    });
  });
});
