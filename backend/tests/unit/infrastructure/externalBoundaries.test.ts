import { describe, it, expect, vi, beforeEach } from "vitest";
import jwt from "jsonwebtoken";
import { UploadFolder } from "../../../src/domain/enums/UploadFolder.ts";
import { OtpPurpose } from "../../../src/domain/enums/OtpPurpose.ts";
import { Role } from "../../../src/domain/enums/Role.ts";
import { CommentClassification } from "../../../src/domain/enums/CommentClassification.ts";
import ApiError from "../../../src/shared/utils/apiError.ts";

// Hoisted mocks for external SDKs
const {
  mockSendMail,
  mockVerifyIdToken,
  mockGetSignedUrl,
  mockPaymentIntentsCreate,
  mockPaymentIntentsRetrieve,
  mockPaymentIntentsCancel,
  mockWebhooksConstructEvent,
  mockGeminiGenerateContent,
} = vi.hoisted(() => ({
  mockSendMail: vi.fn(),
  mockVerifyIdToken: vi.fn(),
  mockGetSignedUrl: vi.fn(),
  mockPaymentIntentsCreate: vi.fn(),
  mockPaymentIntentsRetrieve: vi.fn(),
  mockPaymentIntentsCancel: vi.fn(),
  mockWebhooksConstructEvent: vi.fn(),
  mockGeminiGenerateContent: vi.fn(),
}));

vi.mock("nodemailer", () => ({
  default: {
    createTransport: vi.fn(() => ({
      sendMail: mockSendMail,
    })),
  },
}));

vi.mock("google-auth-library", () => ({
  OAuth2Client: class MockOAuth2Client {
    verifyIdToken = mockVerifyIdToken;
  },
}));

vi.mock("@aws-sdk/s3-request-presigner", () => ({
  getSignedUrl: mockGetSignedUrl,
}));

vi.mock("stripe", () => ({
  default: class MockStripe {
    paymentIntents = {
      create: mockPaymentIntentsCreate,
      retrieve: mockPaymentIntentsRetrieve,
      cancel: mockPaymentIntentsCancel,
    };
    webhooks = {
      constructEvent: mockWebhooksConstructEvent,
    };
  },
}));

vi.mock("@google/genai", () => ({
  GoogleGenAI: class MockGoogleGenAI {
    models = {
      generateContent: mockGeminiGenerateContent,
    };
  },
}));

import JwtService from "../../../src/infrastructure/services/JwtService.ts";
import EmailService from "../../../src/infrastructure/services/EmailService.ts";
import GoogleAuthService from "../../../src/infrastructure/services/GoogleAuthService.ts";
import { S3StorageService } from "../../../src/infrastructure/storage/S3StorageService.ts";
import { s3Client } from "../../../src/infrastructure/config/s3.ts";
import { StripeService } from "../../../src/infrastructure/services/StripeService.ts";
import { GeminiIssueAIService } from "../../../src/infrastructure/services/GeminiIssueAIService.ts";
import { GeminiProposalAIService } from "../../../src/infrastructure/services/GeminiProposalAIService.ts";
import { RedisOtpRepository } from "../../../src/infrastructure/repositories/RedisOtpRepository.ts";
import redisClient from "../../../src/infrastructure/config/redis.ts";
import { checkChatRateLimit } from "../../../src/infrastructure/socket/chatRateLimiter.ts";
import { ProviderType } from "../../../src/domain/enums/ProviderType.ts";

describe("JwtService Security", () => {
  const jwtService = new JwtService();

  it("issues and verifies access, refresh, and reset tokens with isolated secrets", () => {
    const access = jwtService.generateAccessToken("u-1", [Role.USER], "USER");
    const decodedAccess = jwtService.verifyAccessToken(access);
    expect(decodedAccess.userId).toBe("u-1");
    expect(decodedAccess.roles).toEqual([Role.USER]);
    expect(decodedAccess.activeMode).toBe("USER");

    const refresh = jwtService.generateRefreshToken("u-1");
    expect(jwtService.verifyRefreshToken(refresh).userId).toBe("u-1");

    const reset = jwtService.generateResetToken("u-1");
    expect(jwtService.verifyResetToken(reset)).toBe("u-1");

    // Cross-token verification must fail
    expect(() => jwtService.verifyAccessToken(refresh)).toThrow();
    expect(() => jwtService.verifyRefreshToken(access)).toThrow();
    expect(() => jwtService.verifyResetToken(access)).toThrow();
  });

  it("rejects expired and tampered JWT tokens", () => {
    const expired = jwt.sign(
      { userId: "u-1", roles: [Role.USER], activeMode: "USER" },
      process.env.JWT_ACCESS_SECRET!,
      { expiresIn: -10 }
    );
    expect(() => jwtService.verifyAccessToken(expired)).toThrow(jwt.TokenExpiredError);
    expect(() => jwtService.verifyAccessToken(`${expired}tamper`)).toThrow();
  });
});

describe("EmailService (Nodemailer Boundary)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("sends OTP verification email with expected recipient, subject, and OTP code", async () => {
    mockSendMail.mockResolvedValueOnce({ messageId: "msg-1" });
    const emailService = new EmailService();

    await emailService.sendOtpEmail("citizen@example.com", "482910");

    expect(mockSendMail).toHaveBeenCalledTimes(1);
    const mailArgs = mockSendMail.mock.calls[0]?.[0] as {
      to: string;
      subject: string;
      html: string;
    };
    expect(mailArgs.to).toBe("citizen@example.com");
    expect(mailArgs.subject).toBe("JanFix OTP Verification");
    expect(mailArgs.html).toContain("482910");
  });

  it("propagates SMTP errors so callers can fail safely", async () => {
    mockSendMail.mockRejectedValueOnce(new Error("SMTP connection refused"));
    const emailService = new EmailService();
    await expect(emailService.sendOtpEmail("a@b.com", "123456")).rejects.toThrow("SMTP connection refused");
  });
});

describe("GoogleAuthService (OAuth Boundary)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("verifies Google ID token and extracts normalized profile", async () => {
    mockVerifyIdToken.mockResolvedValueOnce({
      getPayload: () => ({
        sub: "google-sub-1",
        email: "asha@gmail.com",
        name: "Asha",
        email_verified: true,
        picture: "https://lh3.googleusercontent.com/avatar.png",
      }),
    });

    const service = new GoogleAuthService();
    const user = await service.verifyCredential("google-id-token");

    expect(user).toEqual({
      googleId: "google-sub-1",
      email: "asha@gmail.com",
      fullName: "Asha",
      emailVerified: true,
      picture: "https://lh3.googleusercontent.com/avatar.png",
    });
  });

  it("rejects empty or incomplete Google token payloads", async () => {
    mockVerifyIdToken.mockResolvedValueOnce({ getPayload: () => undefined });
    const service = new GoogleAuthService();
    await expect(service.verifyCredential("bad")).rejects.toThrow("Invalid Google credential");

    mockVerifyIdToken.mockResolvedValueOnce({
      getPayload: () => ({ sub: "sub-1", email: "a@b.com" }),
    });
    await expect(service.verifyCredential("incomplete")).rejects.toThrow(
      "Incomplete Google account information"
    );
  });
});

describe("S3StorageService (AWS S3 Boundary)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("uploads files under folder prefix and returns presigned URL", async () => {
    const sendSpy = vi.spyOn(s3Client, "send").mockResolvedValueOnce({} as never);
    mockGetSignedUrl.mockResolvedValueOnce("https://s3.signed.example/issues/images/photo.jpg");

    const storage = new S3StorageService();
    const file = {
      originalname: "photo.jpg",
      mimetype: "image/jpeg",
      size: 2048,
      buffer: Buffer.from("jpeg-bytes"),
    } as Express.Multer.File;

    const uploaded = await storage.upload(file, UploadFolder.ISSUE_IMAGES);

    expect(sendSpy).toHaveBeenCalledTimes(1);
    expect(uploaded.key).toMatch(/^issues\/images\/.+-photo\.jpg$/);
    expect(uploaded.url).toBe("https://s3.signed.example/issues/images/photo.jpg");
    expect(uploaded.mimeType).toBe("image/jpeg");
    expect(uploaded.size).toBe(2048);
  });

  it("generates presigned URLs and deletes objects by key", async () => {
    const sendSpy = vi.spyOn(s3Client, "send").mockResolvedValueOnce({} as never);
    mockGetSignedUrl.mockResolvedValueOnce("https://s3.signed.example/doc.pdf");

    const storage = new S3StorageService();
    const url = await storage.getPresignedUrl("issues/doc.pdf");
    expect(url).toBe("https://s3.signed.example/doc.pdf");

    await storage.delete("issues/doc.pdf");
    expect(sendSpy).toHaveBeenCalledTimes(1);
  });
});

describe("StripeService (Payments Boundary)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("creates payment intents with normalized currency and idempotency key", async () => {
    mockPaymentIntentsCreate.mockResolvedValueOnce({ id: "pi_test_1", amount: 50000 });
    const stripeService = new StripeService();

    const pi = await stripeService.createPaymentIntent({
      amountPaise: 50000,
      currency: "INR",
      metadata: { donationId: "don-1" },
      idempotencyKey: "idem-1",
    });

    expect(pi.id).toBe("pi_test_1");
    expect(mockPaymentIntentsCreate).toHaveBeenCalledWith(
      {
        amount: 50000,
        currency: "inr",
        automatic_payment_methods: { enabled: true },
        metadata: { donationId: "don-1" },
      },
      { idempotencyKey: "idem-1" }
    );
  });

  it("validates webhook signatures, retrieves, and cancels payment intents", async () => {
    mockWebhooksConstructEvent.mockReturnValueOnce({ id: "evt_1", type: "payment_intent.succeeded" });
    mockPaymentIntentsRetrieve.mockResolvedValueOnce({ id: "pi_1", status: "succeeded" });
    mockPaymentIntentsCancel.mockResolvedValueOnce({ id: "pi_1", status: "canceled" });

    const stripeService = new StripeService();
    const evt = stripeService.constructWebhookEvent(Buffer.from("{}"), "sig_test");
    expect(evt.type).toBe("payment_intent.succeeded");
    expect((await stripeService.retrievePaymentIntent("pi_1")).status).toBe("succeeded");
    expect((await stripeService.cancelPaymentIntent("pi_1")).status).toBe("canceled");
  });
});

describe("Gemini AI Services (External AI Boundary)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("sanitizes injected comment IDs and unknown classifications in GeminiIssueAIService", async () => {
    const aiService = new GeminiIssueAIService();

    const empty = await aiService.analyzeCommunityComments("Title", "Desc", []);
    expect(empty.classifications).toEqual([]);
    expect(mockGeminiGenerateContent).not.toHaveBeenCalled();

    mockGeminiGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        summary: "Community feedback supports the report.",
        classifications: [
          { commentId: "c-1", classification: "SUPPORTS_REPORT", explanation: "Confirmed" },
          { commentId: "injected-id", classification: "CHALLENGES_REPORT", explanation: "Ignore" },
          { commentId: "c-2", classification: "INVALID_ENUM", explanation: "Weird" },
        ],
      }),
    });

    const result = await aiService.analyzeCommunityComments("Broken Pipe", "Water leak", [
      { id: "c-1", body: "Confirmed leak here" },
      { id: "c-2", body: "When will it be fixed?" },
    ]);

    expect(result.summary).toBe("Community feedback supports the report.");
    expect(result.classifications).toHaveLength(2);
    expect(result.classifications[0]?.classification).toBe(CommentClassification.SUPPORTS_REPORT);
    expect(result.classifications[1]?.classification).toBe(CommentClassification.NEUTRAL);
  });

  it("rejects malformed JSON and empty AI responses safely", async () => {
    const issueAi = new GeminiIssueAIService();
    mockGeminiGenerateContent.mockResolvedValueOnce({ text: "not json" });
    await expect(
      issueAi.analyzeCommunityComments("Title", undefined, [{ id: "c-1", body: "test" }])
    ).rejects.toThrow("AI service returned malformed JSON");

    const propAi = new GeminiProposalAIService();
    mockGeminiGenerateContent.mockResolvedValueOnce({ text: "" });
    await expect(
      propAi.generateIndividualProposalSummary(
        { id: "i-1", title: "Fix road", description: "Desc" },
        {
          proposalId: "p-1",
          providerId: "prov-1",
          providerName: "Fixers",
          providerType: ProviderType.INDIVIDUAL,
          estimatedTeamSize: 3,
          estimatedDurationHours: 5,
          totalBudgetRupees: 1500,
          budgetItems: [{ heading: "Tar", amountRupees: 1500 }],
          executionRoadmap: [{ heading: "Patch", description: "Fill", startTime: "09:00", endTime: "14:00" }],
        }
      )
    ).rejects.toThrow("AI service returned an empty response");
  });
});

describe("Redis OTP Repository & Chat Rate Limiter", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("throws 503 when Redis is disconnected and performs TTL operations when ready", async () => {
    const repo = new RedisOtpRepository();
    vi.spyOn(redisClient, "isReady", "get").mockReturnValue(false);

    await expect(repo.saveOtp("u@test.com", "hashed", OtpPurpose.VERIFY_ACCOUNT)).rejects.toThrow(ApiError);
    await expect(repo.getOtp("u@test.com", OtpPurpose.VERIFY_ACCOUNT)).rejects.toMatchObject({
      statusCode: 503,
    });

    vi.spyOn(redisClient, "isReady", "get").mockReturnValue(true);
    const setSpy = vi.spyOn(redisClient, "set").mockResolvedValueOnce("OK");
    const getSpy = vi.spyOn(redisClient, "get").mockResolvedValueOnce("hashed");
    const delSpy = vi.spyOn(redisClient, "del").mockResolvedValueOnce(1);

    await repo.saveOtp("u@test.com", "hashed", OtpPurpose.VERIFY_ACCOUNT);
    expect(setSpy).toHaveBeenCalledWith("otp:VERIFY_ACCOUNT:u@test.com", "hashed", { EX: 300 });
    expect(await repo.getOtp("u@test.com", OtpPurpose.VERIFY_ACCOUNT)).toBe("hashed");
    expect(getSpy).toHaveBeenCalledWith("otp:VERIFY_ACCOUNT:u@test.com");
    await repo.deleteOtp("u@test.com", OtpPurpose.VERIFY_ACCOUNT);
    expect(delSpy).toHaveBeenCalledWith("otp:VERIFY_ACCOUNT:u@test.com");
  });

  it("enforces chat rate limit using in-memory fallback when Redis is unavailable", async () => {
    vi.spyOn(redisClient, "isReady", "get").mockReturnValue(false);
    const userId = `rate-limit-user-${Date.now()}`;
    for (let i = 0; i < 15; i++) {
      expect(await checkChatRateLimit(userId)).toBe(true);
    }
    expect(await checkChatRateLimit(userId)).toBe(false);
  });
});
