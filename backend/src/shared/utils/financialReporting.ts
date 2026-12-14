import ApiError from "./apiError.ts";
import { HttpStatusCode } from "../enums/HttpStatusCode.ts";
import { IssueStatus } from "../../domain/enums/IssueStatus.ts";
import { ProposalFundingType } from "../../domain/enums/ProposalFundingType.ts";
import type { IssueFundingSnapshot } from "../../domain/entities/Issue.ts";

export const IST_OFFSET_MS = 330 * 60 * 1000;
const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

export type RevenueRangePreset =
    | "THIS_MONTH"
    | "LAST_MONTH"
    | "LAST_3_MONTHS"
    | "THIS_YEAR"
    | "ALL_TIME"
    | "CUSTOM";

export type FeeRecognitionStatus = "EARNED" | "POTENTIAL" | "NOT_APPLICABLE";
export type ReversalStatus = "NONE" | "REVERSED";

export type OperationalReleaseStage =
    | "CREDITED"
    | "ELIGIBLE"
    | "NOT_ELIGIBLE"
    | "ANOMALY_MISSING_CREDIT"
    | "NOT_APPLICABLE";

export type CompletionReleaseStage =
    | "CREDITED"
    | "AWAITING_ADMIN_APPROVAL"
    | "PENDING_COMPLETION"
    | "NOT_ELIGIBLE"
    | "ANOMALY_MISSING_CREDIT"
    | "NOT_APPLICABLE";

export const EARNED_FEE_ISSUE_STATUSES: readonly IssueStatus[] = [
    IssueStatus.GOAL_REACHED,
    IssueStatus.PLANNED,
    IssueStatus.ONGOING,
    IssueStatus.COMPLETED,
    IssueStatus.RESOLVED,
];

export function toSafeIntPaise(value: unknown): number {
    if (typeof value !== "number" || !Number.isFinite(value)) return 0;
    return Math.trunc(value);
}

export function getKolkataCalendarParts(date: Date): {
    year: number;
    month: number; // 1-12
    day: number; // 1-31
    dateKey: string;
    monthKey: string;
} {
    const shifted = new Date(date.getTime() + IST_OFFSET_MS);
    const year = shifted.getUTCFullYear();
    const month = shifted.getUTCMonth() + 1;
    const day = shifted.getUTCDate();
    const mm = String(month).padStart(2, "0");
    const dd = String(day).padStart(2, "0");
    return {
        year,
        month,
        day,
        dateKey: `${year}-${mm}-${dd}`,
        monthKey: `${year}-${mm}`,
    };
}

export function toKolkataMonthKey(date: Date): string {
    return getKolkataCalendarParts(date).monthKey;
}

export function formatKolkataMonthLabel(monthKey: string): string {
    const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
    if (!match) return monthKey;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const utcMid = new Date(Date.UTC(year, month - 1, 1));
    return new Intl.DateTimeFormat("en-IN", {
        month: "short",
        year: "numeric",
        timeZone: "UTC",
    }).format(utcMid);
}

/**
 * Converts a YYYY-MM-DD calendar date in Asia/Kolkata into inclusive UTC start or end instants.
 */
export function parseKolkataDateBoundary(
    dateStr: string,
    boundary: "start" | "end",
    fieldLabel = "date"
): Date {
    const trimmed = dateStr.trim();
    const match = DATE_ONLY_REGEX.exec(trimmed);
    if (!match) {
        throw new ApiError(
            HttpStatusCode.BAD_REQUEST,
            `Invalid ${fieldLabel} "${trimmed}". Expected YYYY-MM-DD format.`
        );
    }
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const check = new Date(Date.UTC(year, month - 1, day));
    if (
        check.getUTCFullYear() !== year ||
        check.getUTCMonth() !== month - 1 ||
        check.getUTCDate() !== day
    ) {
        throw new ApiError(HttpStatusCode.BAD_REQUEST, `Invalid calendar ${fieldLabel} "${trimmed}".`);
    }

    const wallMs =
        boundary === "start"
            ? Date.UTC(year, month - 1, day, 0, 0, 0, 0)
            : Date.UTC(year, month - 1, day, 23, 59, 59, 999);
    return new Date(wallMs - IST_OFFSET_MS);
}

export function kolkataMonthStartUtc(year: number, month1To12: number): Date {
    return new Date(Date.UTC(year, month1To12 - 1, 1, 0, 0, 0, 0) - IST_OFFSET_MS);
}

export function kolkataMonthEndUtc(year: number, month1To12: number): Date {
    // Day 0 of next month in UTC gives last day of target month
    const nextMonthDay0 = new Date(Date.UTC(year, month1To12, 0));
    const lastDay = nextMonthDay0.getUTCDate();
    return new Date(Date.UTC(year, month1To12 - 1, lastDay, 23, 59, 59, 999) - IST_OFFSET_MS);
}

export interface ResolvedDateRange {
    preset: RevenueRangePreset;
    startDate?: Date | undefined;
    endDate?: Date | undefined;
    startDateKey?: string | undefined;
    endDateKey?: string | undefined;
}

export function resolveKolkataDateRange(
    params: {
        rangePreset?: string | undefined;
        startDate?: string | undefined;
        endDate?: string | undefined;
    },
    now: Date = new Date()
): ResolvedDateRange {
    const rawPreset = (params.rangePreset || "ALL_TIME").toUpperCase();
    const validPresets: readonly RevenueRangePreset[] = [
        "THIS_MONTH",
        "LAST_MONTH",
        "LAST_3_MONTHS",
        "THIS_YEAR",
        "ALL_TIME",
        "CUSTOM",
    ];
    const preset: RevenueRangePreset = validPresets.includes(rawPreset as RevenueRangePreset)
        ? (rawPreset as RevenueRangePreset)
        : "ALL_TIME";

    const currentKolkata = getKolkataCalendarParts(now);

    if (preset === "CUSTOM" || params.startDate || params.endDate) {
        const start = params.startDate
            ? parseKolkataDateBoundary(params.startDate, "start", "startDate")
            : undefined;
        const end = params.endDate
            ? parseKolkataDateBoundary(params.endDate, "end", "endDate")
            : undefined;
        if (start && end && start.getTime() > end.getTime()) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                "Start date cannot be after end date."
            );
        }
        return {
            preset: params.startDate || params.endDate ? "CUSTOM" : preset,
            startDate: start,
            endDate: end,
            startDateKey: start ? getKolkataCalendarParts(start).dateKey : undefined,
            endDateKey: end ? getKolkataCalendarParts(end).dateKey : undefined,
        };
    }

    switch (preset) {
        case "THIS_MONTH": {
            const startDate = kolkataMonthStartUtc(currentKolkata.year, currentKolkata.month);
            const endDate = kolkataMonthEndUtc(currentKolkata.year, currentKolkata.month);
            return {
                preset,
                startDate,
                endDate,
                startDateKey: getKolkataCalendarParts(startDate).dateKey,
                endDateKey: getKolkataCalendarParts(endDate).dateKey,
            };
        }
        case "LAST_MONTH": {
            const prevMonth = currentKolkata.month === 1 ? 12 : currentKolkata.month - 1;
            const prevYear = currentKolkata.month === 1 ? currentKolkata.year - 1 : currentKolkata.year;
            const startDate = kolkataMonthStartUtc(prevYear, prevMonth);
            const endDate = kolkataMonthEndUtc(prevYear, prevMonth);
            return {
                preset,
                startDate,
                endDate,
                startDateKey: getKolkataCalendarParts(startDate).dateKey,
                endDateKey: getKolkataCalendarParts(endDate).dateKey,
            };
        }
        case "LAST_3_MONTHS": {
            let startMonth = currentKolkata.month - 2;
            let startYear = currentKolkata.year;
            if (startMonth <= 0) {
                startMonth += 12;
                startYear -= 1;
            }
            const startDate = kolkataMonthStartUtc(startYear, startMonth);
            const endDate = kolkataMonthEndUtc(currentKolkata.year, currentKolkata.month);
            return {
                preset,
                startDate,
                endDate,
                startDateKey: getKolkataCalendarParts(startDate).dateKey,
                endDateKey: getKolkataCalendarParts(endDate).dateKey,
            };
        }
        case "THIS_YEAR": {
            const startDate = kolkataMonthStartUtc(currentKolkata.year, 1);
            const endDate = kolkataMonthEndUtc(currentKolkata.year, 12);
            return {
                preset,
                startDate,
                endDate,
                startDateKey: getKolkataCalendarParts(startDate).dateKey,
                endDateKey: getKolkataCalendarParts(endDate).dateKey,
            };
        }
        case "ALL_TIME":
        default:
            return { preset: "ALL_TIME" };
    }
}

export function classifyIssueFeeRecognition(
    status: IssueStatus,
    fundingType?: ProposalFundingType | null
): FeeRecognitionStatus {
    if (fundingType !== ProposalFundingType.COMMUNITY_FUNDING) {
        return "NOT_APPLICABLE";
    }
    if (EARNED_FEE_ISSUE_STATUSES.includes(status)) {
        return "EARNED";
    }
    if (status === IssueStatus.FUNDRAISING) {
        return "POTENTIAL";
    }
    return "NOT_APPLICABLE";
}

export function resolveIssueRecognitionDate(params: {
    recognitionStatus: FeeRecognitionStatus;
    goalReachedAt?: Date | string | null | undefined;
    selectedAt?: Date | string | null | undefined;
    createdAt?: Date | string | null | undefined;
}): { date: Date | null; usedFallback: boolean } {
    const toValidDate = (v?: Date | string | null): Date | null => {
        if (!v) return null;
        const d = v instanceof Date ? v : new Date(v);
        return Number.isNaN(d.getTime()) ? null : d;
    };

    if (params.recognitionStatus === "EARNED") {
        const goalDate = toValidDate(params.goalReachedAt);
        if (goalDate) {
            return { date: goalDate, usedFallback: false };
        }
        const fallback = toValidDate(params.selectedAt) ?? toValidDate(params.createdAt);
        return { date: fallback, usedFallback: Boolean(fallback) };
    }

    if (params.recognitionStatus === "POTENTIAL") {
        const selDate = toValidDate(params.selectedAt) ?? toValidDate(params.createdAt);
        return { date: selDate, usedFallback: !toValidDate(params.selectedAt) && Boolean(selDate) };
    }

    return { date: toValidDate(params.selectedAt) ?? toValidDate(params.createdAt), usedFallback: false };
}

export interface ProjectReleaseComputation {
    operationalSupportAllocatedPaise: number;
    completionReleaseAllocatedPaise: number;
    operationalSupportCreditedPaise: number;
    completionReleaseCreditedPaise: number;
    expectedOperationalReleasePaise: number;
    expectedCompletionReleasePaise: number;
    remainingEligiblePaise: number;
    awaitingCompletionApprovalPaise: number;
    pendingExecutionCompletionPaise: number;
    notYetEligiblePaise: number;
    totalCreditedPaise: number;
    remainingTotalPaise: number;
    operationalStage: OperationalReleaseStage;
    completionStage: CompletionReleaseStage;
    reconciliationWarnings: string[];
}

/**
 * Pure integer-paise calculation comparing saved issue fundingSnapshot against
 * actual completed ProviderWalletTransaction credits for one issue.
 */
export function computeProjectReleaseState(params: {
    status: IssueStatus;
    completionStatus?: "PENDING" | "APPROVED" | "REJECTED" | undefined;
    fundingSnapshot?: IssueFundingSnapshot | undefined;
    completedOperationalPaise: number;
    completedCompletionPaise: number;
}): ProjectReleaseComputation {
    const { status, completionStatus, fundingSnapshot } = params;
    const completedOp = toSafeIntPaise(params.completedOperationalPaise);
    const completedComp = toSafeIntPaise(params.completedCompletionPaise);
    const warnings: string[] = [];

    if (!fundingSnapshot || fundingSnapshot.fundingType !== ProposalFundingType.COMMUNITY_FUNDING) {
        return {
            operationalSupportAllocatedPaise: 0,
            completionReleaseAllocatedPaise: 0,
            operationalSupportCreditedPaise: completedOp,
            completionReleaseCreditedPaise: completedComp,
            expectedOperationalReleasePaise: 0,
            expectedCompletionReleasePaise: 0,
            remainingEligiblePaise: 0,
            awaitingCompletionApprovalPaise: 0,
            pendingExecutionCompletionPaise: 0,
            notYetEligiblePaise: 0,
            totalCreditedPaise: completedOp + completedComp,
            remainingTotalPaise: 0,
            operationalStage: "NOT_APPLICABLE",
            completionStage: "NOT_APPLICABLE",
            reconciliationWarnings: warnings,
        };
    }

    const opAllocated = toSafeIntPaise(fundingSnapshot.operationalSupportPaise);
    const compAllocated = toSafeIntPaise(fundingSnapshot.finalReleasePaise);

    const opRemaining = Math.max(0, opAllocated - completedOp);
    const compRemaining = Math.max(0, compAllocated - completedComp);

    let operationalStage: OperationalReleaseStage = "NOT_ELIGIBLE";
    let expectedOperationalReleasePaise = 0;
    let remainingEligiblePaise = 0;
    let notYetEligiblePaise = 0;

    if (opAllocated > 0 && completedOp >= opAllocated) {
        operationalStage = "CREDITED";
    } else if (status === IssueStatus.GOAL_REACHED) {
        operationalStage = "ELIGIBLE";
        expectedOperationalReleasePaise = opRemaining;
        remainingEligiblePaise += opRemaining;
    } else if (
        status === IssueStatus.PERMISSION_PENDING ||
        status === IssueStatus.FUNDRAISING
    ) {
        operationalStage = "NOT_ELIGIBLE";
        expectedOperationalReleasePaise = opRemaining;
        notYetEligiblePaise += opRemaining;
    } else if (opRemaining > 0) {
        operationalStage = "ANOMALY_MISSING_CREDIT";
        expectedOperationalReleasePaise = opRemaining;
        warnings.push(
            `Issue is in ${status} status but operational support credit (₹${(opRemaining / 100).toFixed(2)}) is missing from completed wallet transactions.`
        );
    }

    if (
        fundingSnapshot.operationalSupportReleasedAt &&
        opAllocated > 0 &&
        completedOp === 0
    ) {
        warnings.push(
            "Funding snapshot records operationalSupportReleasedAt, but no completed OPERATIONAL_SUPPORT wallet transaction exists."
        );
    }

    let completionStage: CompletionReleaseStage;
    let expectedCompletionReleasePaise = 0;
    let awaitingCompletionApprovalPaise = 0;
    let pendingExecutionCompletionPaise = 0;

    if (compAllocated > 0 && completedComp >= compAllocated) {
        completionStage = "CREDITED";
    } else if (status === IssueStatus.RESOLVED || status === IssueStatus.COMPLETED) {
        if (compRemaining > 0) {
            completionStage = "ANOMALY_MISSING_CREDIT";
            expectedCompletionReleasePaise = compRemaining;
            warnings.push(
                `Issue is ${status}, but expected final completion release (₹${(compRemaining / 100).toFixed(2)}) is missing from completed wallet transactions.`
            );
        } else {
            completionStage = "CREDITED";
        }
    } else if (
        (status === IssueStatus.PLANNED || status === IssueStatus.ONGOING) &&
        completionStatus === "PENDING"
    ) {
        completionStage = "AWAITING_ADMIN_APPROVAL";
        expectedCompletionReleasePaise = compRemaining;
        awaitingCompletionApprovalPaise = compRemaining;
    } else if (status === IssueStatus.PLANNED || status === IssueStatus.ONGOING) {
        completionStage = "PENDING_COMPLETION";
        expectedCompletionReleasePaise = compRemaining;
        pendingExecutionCompletionPaise = compRemaining;
        notYetEligiblePaise += compRemaining;
    } else {
        completionStage = "NOT_ELIGIBLE";
        expectedCompletionReleasePaise = compRemaining;
        notYetEligiblePaise += compRemaining;
    }

    if (
        fundingSnapshot.finalReleaseCreditedAt &&
        compAllocated > 0 &&
        completedComp === 0
    ) {
        warnings.push(
            "Funding snapshot records finalReleaseCreditedAt, but no completed COMPLETION_RELEASE wallet transaction exists."
        );
    }

    return {
        operationalSupportAllocatedPaise: opAllocated,
        completionReleaseAllocatedPaise: compAllocated,
        operationalSupportCreditedPaise: completedOp,
        completionReleaseCreditedPaise: completedComp,
        expectedOperationalReleasePaise,
        expectedCompletionReleasePaise,
        remainingEligiblePaise,
        awaitingCompletionApprovalPaise,
        pendingExecutionCompletionPaise,
        notYetEligiblePaise,
        totalCreditedPaise: completedOp + completedComp,
        remainingTotalPaise: opRemaining + compRemaining,
        operationalStage,
        completionStage,
        reconciliationWarnings: warnings,
    };
}

export interface WalletReconciliationReport {
    storedBalancePaise: number;
    storedTotalCreditedPaise: number;
    completedCreditsPaise: number;
    completedDebitsPaise: number;
    expectedBalancePaise: number;
    discrepancyPaise: number;
    isReconciled: boolean;
    warnings: string[];
}

export function reconcileProviderWallet(params: {
    storedBalancePaise: number;
    storedTotalCreditedPaise: number;
    completedCreditsPaise: number;
    completedDebitsPaise: number;
}): WalletReconciliationReport {
    const storedBalance = toSafeIntPaise(params.storedBalancePaise);
    const storedTotalCredited = toSafeIntPaise(params.storedTotalCreditedPaise);
    const credits = toSafeIntPaise(params.completedCreditsPaise);
    const debits = toSafeIntPaise(params.completedDebitsPaise);
    const expectedBalance = credits - debits;
    const discrepancy = storedBalance - expectedBalance;
    const warnings: string[] = [];

    if (storedBalance !== expectedBalance) {
        warnings.push(
            `Stored wallet balance (${storedBalance} paise) differs from reconciled transaction net (${expectedBalance} paise) by ${discrepancy} paise.`
        );
    }
    if (storedTotalCredited !== credits) {
        warnings.push(
            `Stored totalCreditedPaise (${storedTotalCredited} paise) differs from completed credit sum (${credits} paise).`
        );
    }

    return {
        storedBalancePaise: storedBalance,
        storedTotalCreditedPaise: storedTotalCredited,
        completedCreditsPaise: credits,
        completedDebitsPaise: debits,
        expectedBalancePaise: expectedBalance,
        discrepancyPaise: discrepancy,
        isReconciled: warnings.length === 0,
        warnings,
    };
}
