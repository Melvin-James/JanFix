import { describe, it, expect, vi } from "vitest";
import mongoose, { Types } from "mongoose";
import type { Response } from "express";
import {
  extractMongoDatabaseName,
  isExplicitTestDatabaseName,
  assertSafeTestMongoUri,
  resolveTrustProxySetting,
} from "../../../src/infrastructure/config/env.ts";
import { cleanupTestJanFixFundsLedger } from "../../../src/tests/helpers/janFixFundsTestHelper.ts";
import { JanFixFundsTransactionModel } from "../../../src/infrastructure/models/JanFixFundsTransactionModel.ts";
import { JanFixFundsAccountModel } from "../../../src/infrastructure/models/JanFixFundsAccountModel.ts";
import { hashData, compareData } from "../../../src/shared/utils/hashUtil.ts";
import generateOtp from "../../../src/shared/utils/generateOtp.ts";
import {
  parseDateOnlyToUtcMidnight,
  getTodayUtcMidnight,
  formatUtcDateOnly,
} from "../../../src/shared/utils/dateOnly.ts";
import ApiError from "../../../src/shared/utils/apiError.ts";
import {
  sendSuccess,
  sendPaginated,
  sendError,
} from "../../../src/shared/response/ApiResponse.ts";
import { HttpStatusCode } from "../../../src/shared/enums/HttpStatusCode.ts";
import {
  ISSUE_INTERACTION_WINDOW_MS,
  getIssueInteractionDeadline,
  isIssueInteractionOpen,
  isIssueEligibleForReview,
  getReviewEligibilityThreshold,
} from "../../../src/shared/utils/issueEligibility.ts";
import {
  parseTimeOfDay,
  combineDateAndTimeInKolkata,
  decomposeInstantInKolkata,
  validateAndSortExecutionRoadmap,
  deriveProposalSchedule,
  getEffectiveExecutionStatus,
} from "../../../src/shared/utils/workSchedule.ts";
import {
  classifyIssueFeeRecognition,
  resolveIssueRecognitionDate,
  resolveKolkataDateRange,
  computeProjectReleaseState,
  reconcileProviderWallet,
} from "../../../src/shared/utils/financialReporting.ts";
import { IssueStatus } from "../../../src/domain/enums/IssueStatus.ts";
import { ExecutionStatus } from "../../../src/domain/enums/ExecutionStatus.ts";
import { ProposalFundingType } from "../../../src/domain/enums/ProposalFundingType.ts";

describe("Environment & Database Safety Helpers", () => {
  it("extracts database name from mongodb:// and mongodb+srv:// URIs", () => {
    expect(extractMongoDatabaseName("mongodb+srv://user:pass@cluster.example.net/janfix_test?retryWrites=true")).toBe(
      "janfix_test"
    );
    expect(extractMongoDatabaseName("mongodb://h1:27017,h2:27017/JanFix?ssl=true")).toBe("JanFix");
    expect(extractMongoDatabaseName("mongodb://localhost:27017/")).toBeNull();
    expect(extractMongoDatabaseName("not-a-uri")).toBeNull();
  });

  it("validates explicit test database names and rejects JanFix, bare test, and system databases", () => {
    expect(isExplicitTestDatabaseName("janfix_test")).toBe(true);
    expect(isExplicitTestDatabaseName("janfix_unit_test")).toBe(true);
    expect(isExplicitTestDatabaseName("janfix-test")).toBe(true);
    expect(isExplicitTestDatabaseName("JanFix")).toBe(false);
    expect(isExplicitTestDatabaseName("janfix")).toBe(false);
    expect(isExplicitTestDatabaseName("test")).toBe(false);
    expect(isExplicitTestDatabaseName("_test")).toBe(false);
    expect(isExplicitTestDatabaseName("-test")).toBe(false);
    expect(isExplicitTestDatabaseName("test_janfix")).toBe(false);
    expect(isExplicitTestDatabaseName("janfix_test/extra")).toBe(false);
    expect(isExplicitTestDatabaseName("admin")).toBe(false);
    expect(isExplicitTestDatabaseName("local")).toBe(false);
    expect(isExplicitTestDatabaseName("config")).toBe(false);
    expect(isExplicitTestDatabaseName(null)).toBe(false);
  });

  it("assertSafeTestMongoUri rejects missing or non-test database URIs", () => {
    expect(() => assertSafeTestMongoUri(undefined)).toThrow(/Missing test database URI/);
    expect(() => assertSafeTestMongoUri("mongodb+srv://u:p@host/JanFix?retryWrites=true")).toThrow(
      /Refusing to run tests against non-test MongoDB database/
    );
    expect(() => assertSafeTestMongoUri("mongodb+srv://u:p@host/test?retryWrites=true")).toThrow(
      /Refusing to run tests against non-test MongoDB database/
    );
    expect(assertSafeTestMongoUri("mongodb+srv://u:p@host/janfix_test?retryWrites=true")).toContain(
      "/janfix_test"
    );
  });

  it("cleanupTestJanFixFundsLedger refuses non-test or disconnected databases and reverts only tracked credits on test DB", async () => {
    const issueId = new Types.ObjectId();
    const donationId = new Types.ObjectId();

    vi.spyOn(mongoose.connection, "readyState", "get").mockReturnValue(0);
    await expect(
      cleanupTestJanFixFundsLedger({ issueIds: [issueId], donationIds: [donationId] })
    ).rejects.toThrow(/SAFETY ABORT.*active MongoDB test connection/);

    const originalNameDescriptor = Object.getOwnPropertyDescriptor(mongoose.connection, "name");
    const setMockDbName = (dbName: string) => {
      Object.defineProperty(mongoose.connection, "name", {
        value: dbName,
        configurable: true,
        writable: true,
      });
    };

    try {
      vi.spyOn(mongoose.connection, "readyState", "get").mockReturnValue(1);
      setMockDbName("JanFix");
      await expect(
        cleanupTestJanFixFundsLedger({ issueIds: [issueId], donationIds: [donationId] })
      ).rejects.toThrow(/SAFETY ABORT.*non-test MongoDB database "JanFix"/);

      setMockDbName("test");
      await expect(
        cleanupTestJanFixFundsLedger({ issueIds: [], donationIds: [] })
      ).rejects.toThrow(/SAFETY ABORT.*non-test MongoDB database "test"/);

      setMockDbName("janfix_test");
      const txId = new Types.ObjectId();
      const findMock = vi.spyOn(JanFixFundsTransactionModel, "find").mockReturnValue({
        select: () => ({
          lean: async () => [{ _id: txId, type: "CONTRIBUTION_RECEIVED", direction: "CREDIT", amountPaise: 5000 }],
        }),
      } as never);
      const deleteMock = vi.spyOn(JanFixFundsTransactionModel, "findOneAndDelete").mockReturnValue({
        lean: async () => [{ _id: txId, type: "CONTRIBUTION_RECEIVED", direction: "CREDIT", amountPaise: 5000 }][0],
      } as never);
      const accountMock = vi.spyOn(JanFixFundsAccountModel, "findOneAndUpdate").mockResolvedValue({} as never);

      const reverted = await cleanupTestJanFixFundsLedger({
        issueIds: [issueId],
        donationIds: [donationId],
      });
      expect(reverted).toBe(5000);
      expect(findMock).toHaveBeenCalledTimes(1);
      expect(deleteMock).toHaveBeenCalledWith({ _id: txId });
      expect(accountMock).toHaveBeenCalledTimes(1);
    } finally {
      if (originalNameDescriptor) {
        Object.defineProperty(mongoose.connection, "name", originalNameDescriptor);
      } else {
        delete (mongoose.connection as { name?: string }).name;
      }
    }
  });

  it("resolveTrustProxySetting parses hops, false, and named presets", () => {
    expect(resolveTrustProxySetting(undefined)).toBeUndefined();
    expect(resolveTrustProxySetting("false")).toBe(false);
    expect(resolveTrustProxySetting("1")).toBe(1);
    expect(resolveTrustProxySetting("loopback")).toBe("loopback");
  });
});

describe("Hashing, OTP & Date Utilities", () => {
  it("hashes and verifies passwords with bcrypt", async () => {
    const hash = await hashData("StrongPass@1", 4);
    expect(hash).not.toBe("StrongPass@1");
    expect(await compareData("StrongPass@1", hash)).toBe(true);
    expect(await compareData("WrongPass@1", hash)).toBe(false);
  });

  it("generates 6-digit numeric OTP strings within [100000, 999999]", () => {
    for (let i = 0; i < 20; i++) {
      const otp = generateOtp();
      expect(otp).toMatch(/^\d{6}$/);
      const num = Number(otp);
      expect(num).toBeGreaterThanOrEqual(100000);
      expect(num).toBeLessThanOrEqual(999999);
    }
  });

  it("parses YYYY-MM-DD and timezone-qualified ISO dates to UTC midnight without shift", () => {
    const d1 = parseDateOnlyToUtcMidnight("2026-02-28");
    expect(d1.toISOString()).toBe("2026-02-28T00:00:00.000Z");
    expect(formatUtcDateOnly(d1)).toBe("2026-02-28");

    const d2 = parseDateOnlyToUtcMidnight("2026-05-10T23:45:00+05:30");
    expect(d2.toISOString()).toBe("2026-05-10T00:00:00.000Z");

    const today = getTodayUtcMidnight(new Date("2026-05-10T18:15:00.000Z"));
    expect(today.toISOString()).toBe("2026-05-10T00:00:00.000Z");

    expect(() => parseDateOnlyToUtcMidnight("2026-02-30")).toThrow(ApiError);
    expect(() => parseDateOnlyToUtcMidnight("2026-05-10T10:00:00")).toThrow(ApiError);
    expect(() => parseDateOnlyToUtcMidnight("")).toThrow(ApiError);
    expect(() => parseDateOnlyToUtcMidnight(new Date("invalid"))).toThrow(ApiError);
  });
});

describe("ApiResponse & ApiError", () => {
  const createCaptureRes = () => {
    let statusCode = 200;
    let body: Record<string, unknown> = {};
    const res = {
      status: vi.fn((code: number) => {
        statusCode = code;
        return res;
      }),
      json: vi.fn((payload: Record<string, unknown>) => {
        body = payload;
        return res;
      }),
    } as unknown as Response;
    return { res, getStatus: () => statusCode, getBody: () => body };
  };

  it("formats sendSuccess, sendPaginated, and sendError responses consistently", () => {
    const cap1 = createCaptureRes();
    sendSuccess(cap1.res, { id: "1" }, "Created", HttpStatusCode.CREATED, { issue: { id: "1" } });
    expect(cap1.getStatus()).toBe(201);
    expect(cap1.getBody()).toEqual({
      success: true,
      message: "Created",
      data: { id: "1" },
      issue: { id: "1" },
    });

    const cap2 = createCaptureRes();
    const pagination = { page: 2, pageSize: 10, totalItems: 15, totalPages: 2 };
    sendPaginated(cap2.res, [{ id: "a" }], pagination, "items");
    expect(cap2.getStatus()).toBe(200);
    expect(cap2.getBody()).toEqual({
      success: true,
      data: [{ id: "a" }],
      pagination,
      items: [{ id: "a" }],
    });

    const cap3 = createCaptureRes();
    sendError(cap3.res, "Bad input", HttpStatusCode.BAD_REQUEST, [{ field: "name" }]);
    expect(cap3.getStatus()).toBe(400);
    expect(cap3.getBody()).toEqual({
      success: false,
      message: "Bad input",
      errors: [{ field: "name" }],
    });
  });
});

describe("Issue Eligibility Window", () => {
  it("treats interaction as open strictly before deadline and review-eligible at/after deadline", () => {
    const createdAt = new Date("2026-08-01T10:00:00.000Z");
    const deadline = getIssueInteractionDeadline(createdAt);
    expect(deadline.getTime() - createdAt.getTime()).toBe(ISSUE_INTERACTION_WINDOW_MS);

    const beforeDeadline = new Date(deadline.getTime() - 1);
    expect(isIssueInteractionOpen(createdAt, beforeDeadline)).toBe(true);
    expect(isIssueEligibleForReview(createdAt, beforeDeadline)).toBe(false);

    expect(isIssueInteractionOpen(createdAt, deadline)).toBe(false);
    expect(isIssueEligibleForReview(createdAt, deadline)).toBe(true);

    const threshold = getReviewEligibilityThreshold(deadline);
    expect(threshold.getTime()).toBe(createdAt.getTime());
  });
});

describe("Work Schedule & Asia/Kolkata Time Calculations", () => {
  it("combines and decomposes calendar date + HH:mm in Asia/Kolkata (UTC+05:30)", () => {
    const combined = combineDateAndTimeInKolkata("2026-09-15", "09:30");
    // 09:30 IST = 04:00 UTC
    expect(combined.scheduledStartAt.toISOString()).toBe("2026-09-15T04:00:00.000Z");
    expect(combined.timezone).toBe("Asia/Kolkata");

    const decomposed = decomposeInstantInKolkata(combined.scheduledStartAt);
    expect(decomposed.dateKey).toBe("2026-09-15");
    expect(decomposed.timeOfDay).toBe("09:30");

    expect(() => parseTimeOfDay("24:00")).toThrow(ApiError);
    expect(() => parseTimeOfDay("")).toThrow(ApiError);
  });

  it("validates, sorts, and rejects overlapping execution roadmap items", () => {
    const sorted = validateAndSortExecutionRoadmap([
      { heading: "Finish", description: "Cleanup", startTime: "11:00", endTime: "13:00", order: 1 },
      { heading: "Prep", description: "Materials", startTime: "08:30", endTime: "10:30", order: 0 },
    ]);
    expect(sorted[0]?.heading).toBe("Prep");
    expect(sorted[0]?.order).toBe(0);
    expect(sorted[1]?.heading).toBe("Finish");
    expect(sorted[1]?.order).toBe(1);

    expect(() =>
      validateAndSortExecutionRoadmap([
        { heading: "A", description: "d1", startTime: "09:00", endTime: "11:00", order: 0 },
        { heading: "B", description: "d2", startTime: "10:30", endTime: "12:00", order: 1 },
      ])
    ).toThrow(/overlap/i);

    expect(() =>
      validateAndSortExecutionRoadmap([
        { heading: "Bad", description: "d", startTime: "14:00", endTime: "13:00", order: 0 },
      ])
    ).toThrow(/after start time/i);
  });

  it("derives initial proposal schedule and effective legacy execution status", () => {
    const snapshot = deriveProposalSchedule({
      expectedStartDate: "2026-10-01",
      executionRoadmap: [
        { heading: "Work", description: "Execute repair", startTime: "08:00", endTime: "16:30", order: 0 },
      ],
      proposalId: "prop-1",
      capturedAt: new Date("2026-09-20T00:00:00.000Z"),
      capturedBy: "prov-1",
    });

    expect(snapshot.version).toBe(1);
    expect(snapshot.scheduledStartAt.toISOString()).toBe("2026-10-01T02:30:00.000Z");
    expect(snapshot.scheduledCompletionAt?.toISOString()).toBe("2026-10-01T11:00:00.000Z");

    expect(getEffectiveExecutionStatus({ status: IssueStatus.PLANNED })).toBe(ExecutionStatus.UPCOMING);
    expect(
      getEffectiveExecutionStatus({
        status: IssueStatus.PLANNED,
        executionDetails: { actualStartedAt: new Date() },
      })
    ).toBe(ExecutionStatus.ONGOING);
  });
});

describe("Financial Reporting & Reconciliation Pure Functions", () => {
  it("classifies fee recognition and resolves recognition dates", () => {
    expect(classifyIssueFeeRecognition(IssueStatus.FUNDRAISING, ProposalFundingType.COMMUNITY_FUNDING)).toBe(
      "POTENTIAL"
    );
    expect(classifyIssueFeeRecognition(IssueStatus.GOAL_REACHED, ProposalFundingType.COMMUNITY_FUNDING)).toBe(
      "EARNED"
    );
    expect(classifyIssueFeeRecognition(IssueStatus.RESOLVED, ProposalFundingType.NGO_OWN_FUNDING)).toBe(
      "NOT_APPLICABLE"
    );

    const goalAt = new Date("2026-11-01T00:00:00.000Z");
    const rec = resolveIssueRecognitionDate({
      recognitionStatus: "EARNED",
      goalReachedAt: goalAt,
      selectedAt: new Date("2026-10-25T00:00:00.000Z"),
    });
    expect(rec.date?.toISOString()).toBe(goalAt.toISOString());
    expect(rec.usedFallback).toBe(false);
  });

  it("computes Kolkata date ranges and detects wallet reconciliation mismatches", () => {
    const custom = resolveKolkataDateRange({
      rangePreset: "CUSTOM",
      startDate: "2026-12-01",
      endDate: "2026-12-01",
    });
    expect(custom.startDate?.toISOString()).toBe("2026-11-30T18:30:00.000Z");
    expect(custom.endDate?.toISOString()).toBe("2026-12-01T18:29:59.999Z");

    expect(() =>
      resolveKolkataDateRange({ rangePreset: "CUSTOM", startDate: "2026-12-10", endDate: "2026-12-01" })
    ).toThrow(/after end date/i);

    const releaseState = computeProjectReleaseState({
      status: IssueStatus.GOAL_REACHED,
      fundingSnapshot: {
        fundingType: ProposalFundingType.COMMUNITY_FUNDING,
        providerBudgetPaise: 100000,
        platformFeeRatePercent: 10,
        platformFeePaise: 10000,
        fundingTargetPaise: 110000,
        amountRaisedPaise: 110000,
        operationalSupportPercent: 30,
        operationalSupportPaise: 30000,
        finalReleasePercent: 70,
        finalReleasePaise: 70000,
        selectedProposalId: "prop-1",
        selectedAt: new Date(),
      },
      completedOperationalPaise: 0,
      completedCompletionPaise: 0,
    });
    expect(releaseState.operationalStage).toBe("ELIGIBLE");
    expect(releaseState.remainingEligiblePaise).toBe(30000);
    expect(releaseState.completionStage).toBe("NOT_ELIGIBLE");

    const okWallet = reconcileProviderWallet({
      storedBalancePaise: 30000,
      storedTotalCreditedPaise: 30000,
      completedCreditsPaise: 30000,
      completedDebitsPaise: 0,
    });
    expect(okWallet.isReconciled).toBe(true);
    expect(okWallet.discrepancyPaise).toBe(0);

    const badWallet = reconcileProviderWallet({
      storedBalancePaise: 25000,
      storedTotalCreditedPaise: 30000,
      completedCreditsPaise: 30000,
      completedDebitsPaise: 0,
    });
    expect(badWallet.isReconciled).toBe(false);
    expect(badWallet.discrepancyPaise).toBe(-5000);
  });
});
