import ApiError from "./apiError.ts";
import { HttpStatusCode } from "../enums/HttpStatusCode.ts";
import { ExecutionStatus } from "../../domain/enums/ExecutionStatus.ts";
import { IssueStatus } from "../../domain/enums/IssueStatus.ts";
import type {
    Issue,
    IssueExecutionDetails,
    ScheduleSource,
    WorkScheduleSnapshot,
} from "../../domain/entities/Issue.ts";
import type { ExecutionRoadmapItem } from "../../domain/entities/Proposal.ts";

export const CANONICAL_SCHEDULE_TIMEZONE = "Asia/Kolkata";
const IST_OFFSET_MS = 330 * 60 * 1000; // UTC+05:30 (India Standard Time has no DST)

export const WORK_POSTPONEMENT_WINDOW_MS = 24 * 60 * 60 * 1000;
export const WORK_START_GRACE_PERIOD_MS = 30 * 60 * 1000;

const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_HH_MM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function parseTimeOfDay(timeInput: string | undefined | null): {
    hour: number;
    minute: number;
    timeOfDay: string;
} {
    if (typeof timeInput !== "string" || !timeInput.trim()) {
        throw new ApiError(
            HttpStatusCode.BAD_REQUEST,
            "Selected proposal is missing a valid first roadmap item start time (HH:mm)."
        );
    }

    const trimmed = timeInput.trim();
    const match = TIME_HH_MM_REGEX.exec(trimmed);
    if (!match) {
        throw new ApiError(
            HttpStatusCode.BAD_REQUEST,
            `Invalid start time "${trimmed}". Expected 24-hour HH:mm format.`
        );
    }

    return {
        hour: Number(match[1]),
        minute: Number(match[2]),
        timeOfDay: trimmed,
    };
}

export function extractUtcDateKey(dateInput: Date | string | undefined | null): string {
    if (!dateInput) {
        throw new ApiError(
            HttpStatusCode.BAD_REQUEST,
            "Expected work-start date is missing."
        );
    }

    if (typeof dateInput === "string") {
        const trimmed = dateInput.trim();
        const prefixMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
        if (prefixMatch) {
            const year = Number(prefixMatch[1]);
            const month = Number(prefixMatch[2]);
            const day = Number(prefixMatch[3]);
            const verify = new Date(Date.UTC(year, month - 1, day));
            if (
                verify.getUTCFullYear() === year &&
                verify.getUTCMonth() === month - 1 &&
                verify.getUTCDate() === day
            ) {
                return `${prefixMatch[1]}-${prefixMatch[2]}-${prefixMatch[3]}`;
            }
        }
    }

    const parsed = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (Number.isNaN(parsed.getTime())) {
        throw new ApiError(HttpStatusCode.BAD_REQUEST, "Expected work-start date is invalid.");
    }

    return parsed.toISOString().slice(0, 10);
}

/**
 * Combines a calendar date ("YYYY-MM-DD" or UTC-midnight Date) and "HH:mm" time of day
 * in canonical Asia/Kolkata (UTC+05:30) timezone into a deterministic UTC Date instant.
 */
export function combineDateAndTimeInKolkata(
    dateInput: Date | string | undefined | null,
    timeInput: string | undefined | null
): {
    scheduledStartAt: Date;
    dateKey: string;
    timeOfDay: string;
    timezone: string;
} {
    const dateKey = extractUtcDateKey(dateInput);
    const match = DATE_ONLY_REGEX.exec(dateKey);
    if (!match) {
        throw new ApiError(HttpStatusCode.BAD_REQUEST, "Invalid schedule calendar date.");
    }

    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const { hour, minute, timeOfDay } = parseTimeOfDay(timeInput);

    // Construct UTC date at the wall-clock fields, then subtract IST offset (+05:30)
    const wallClockAsUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
    const scheduledStartAt = new Date(wallClockAsUtcMs - IST_OFFSET_MS);

    return {
        scheduledStartAt,
        dateKey,
        timeOfDay,
        timezone: CANONICAL_SCHEDULE_TIMEZONE,
    };
}

/**
 * Extracts dateKey and timeOfDay in Asia/Kolkata from any UTC Date instant.
 */
export function decomposeInstantInKolkata(instant: Date): {
    scheduledStartAt: Date;
    dateKey: string;
    timeOfDay: string;
    timezone: string;
} {
    if (!(instant instanceof Date) || Number.isNaN(instant.getTime())) {
        throw new ApiError(HttpStatusCode.BAD_REQUEST, "Invalid schedule timestamp.");
    }

    const istShifted = new Date(instant.getTime() + IST_OFFSET_MS);
    const year = istShifted.getUTCFullYear();
    const month = String(istShifted.getUTCMonth() + 1).padStart(2, "0");
    const day = String(istShifted.getUTCDate()).padStart(2, "0");
    const hour = String(istShifted.getUTCHours()).padStart(2, "0");
    const minute = String(istShifted.getUTCMinutes()).padStart(2, "0");

    return {
        scheduledStartAt: instant,
        dateKey: `${year}-${month}-${day}`,
        timeOfDay: `${hour}:${minute}`,
        timezone: CANONICAL_SCHEDULE_TIMEZONE,
    };
}

/**
 * Validates and deterministically sorts an execution roadmap using the exact
 * rules enforced by proposal submission (non-empty items, HH:mm bounds,
 * endTime > startTime, and no time overlaps).
 */
export function validateAndSortExecutionRoadmap(
    items: ExecutionRoadmapItem[] | undefined | null,
    contextLabel = "execution roadmap"
): ExecutionRoadmapItem[] {
    if (!Array.isArray(items) || items.length === 0) {
        throw new ApiError(
            HttpStatusCode.BAD_REQUEST,
            `Cannot activate schedule: ${contextLabel} must contain at least one activity.`
        );
    }

    const normalized = items.map((item, idx) => {
        const heading = typeof item.heading === "string" ? item.heading.trim() : "";
        const description = typeof item.description === "string" ? item.description.trim() : "";

        if (!heading) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                `Roadmap item ${idx + 1} is missing an activity heading.`
            );
        }
        if (heading.length > 100) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                `Roadmap item "${heading.slice(0, 30)}..." heading exceeds 100 characters.`
            );
        }
        if (!description) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                `Roadmap item "${heading}" is missing a description.`
            );
        }
        if (description.length > 1000) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                `Roadmap item "${heading}" description exceeds 1000 characters.`
            );
        }

        const start = parseTimeOfDay(item.startTime);
        const end = parseTimeOfDay(item.endTime);
        const startMin = start.hour * 60 + start.minute;
        const endMin = end.hour * 60 + end.minute;

        if (endMin <= startMin) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                `Roadmap item "${heading}" end time (${end.timeOfDay}) must be after start time (${start.timeOfDay}).`
            );
        }

        return {
            ...(item.id ? { id: item.id } : {}),
            heading,
            description,
            startTime: start.timeOfDay,
            endTime: end.timeOfDay,
            startMin,
            endMin,
            originalOrder: typeof item.order === "number" ? item.order : idx,
        };
    });

    normalized.sort((a, b) => a.startMin - b.startMin || a.originalOrder - b.originalOrder);

    for (let i = 1; i < normalized.length; i += 1) {
        const prev = normalized[i - 1]!;
        const curr = normalized[i]!;
        if (curr.startMin < prev.endMin) {
            throw new ApiError(
                HttpStatusCode.BAD_REQUEST,
                `Roadmap activities "${prev.heading}" (${prev.startTime}-${prev.endTime}) and "${curr.heading}" (${curr.startTime}-${curr.endTime}) cannot overlap.`
            );
        }
    }

    return normalized.map((item, idx) => ({
        ...(item.id ? { id: item.id } : {}),
        heading: item.heading,
        description: item.description,
        startTime: item.startTime,
        endTime: item.endTime,
        order: idx,
    }));
}

/**
 * Derives a complete WorkScheduleSnapshot from a calendar date ("YYYY-MM-DD" or Date)
 * and a full execution roadmap in canonical Asia/Kolkata timezone.
 */
export function deriveScheduleFromDateAndRoadmap(params: {
    version: number;
    scheduledDate: Date | string | undefined | null;
    executionRoadmap: ExecutionRoadmapItem[] | undefined | null;
    source: ScheduleSource;
    capturedAt: Date;
    capturedBy: string;
    proposalId?: string | undefined;
    postponementRequestId?: string | undefined;
}): WorkScheduleSnapshot {
    if (!params.scheduledDate) {
        throw new ApiError(
            HttpStatusCode.BAD_REQUEST,
            "Cannot activate schedule: scheduled date is missing."
        );
    }

    const sortedRoadmap = validateAndSortExecutionRoadmap(params.executionRoadmap);
    const firstItem = sortedRoadmap[0]!;
    const lastItem = sortedRoadmap[sortedRoadmap.length - 1]!;

    const startCombined = combineDateAndTimeInKolkata(params.scheduledDate, firstItem.startTime);
    const completionCombined = combineDateAndTimeInKolkata(params.scheduledDate, lastItem.endTime);

    if (completionCombined.scheduledStartAt.getTime() <= startCombined.scheduledStartAt.getTime()) {
        throw new ApiError(
            HttpStatusCode.BAD_REQUEST,
            "Scheduled completion time must be strictly after scheduled start time."
        );
    }

    return {
        version: params.version,
        scheduledStartAt: startCombined.scheduledStartAt,
        scheduledCompletionAt: completionCombined.scheduledStartAt,
        scheduledDate: startCombined.dateKey,
        dateKey: startCombined.dateKey,
        timeOfDay: startCombined.timeOfDay,
        completionTimeOfDay: completionCombined.timeOfDay,
        timezone: CANONICAL_SCHEDULE_TIMEZONE,
        executionRoadmap: sortedRoadmap,
        source: params.source,
        setAt: params.capturedAt,
        setBy: params.capturedBy,
        proposalId: params.proposalId,
        postponementRequestId: params.postponementRequestId,
    };
}

/**
 * Derives the authoritative initial schedule from Issue.executionDetails.expectedStartDate
 * and the selected proposal's complete executionRoadmap in Asia/Kolkata.
 */
export function deriveProposalSchedule(params: {
    expectedStartDate: Date | string | undefined | null;
    executionRoadmap: ExecutionRoadmapItem[] | undefined | null;
    proposalId: string;
    capturedAt: Date;
    capturedBy: string;
}): WorkScheduleSnapshot {
    if (!params.expectedStartDate) {
        throw new ApiError(
            HttpStatusCode.BAD_REQUEST,
            "Cannot activate schedule: provider expected start date is missing."
        );
    }

    return deriveScheduleFromDateAndRoadmap({
        version: 1,
        scheduledDate: params.expectedStartDate,
        executionRoadmap: params.executionRoadmap,
        source: "ORIGINAL_PROPOSAL",
        capturedAt: params.capturedAt,
        capturedBy: params.capturedBy,
        proposalId: params.proposalId,
    });
}

/**
 * Resolves the authoritative scheduled completion timestamp (Asia/Kolkata) from
 * activeSchedule (taking precedence after rescheduling) or expectedStartDate + selectedProposal.executionRoadmap.
 */
export function resolveScheduledCompletionAt(
    issue: Pick<Issue, "executionDetails">,
    selectedProposalRoadmap?: ExecutionRoadmapItem[] | null
): Date {
    const active = issue.executionDetails?.activeSchedule;
    if (active) {
        if (active.executionRoadmap && active.executionRoadmap.length > 0 && (active.scheduledDate || active.dateKey)) {
            const sorted = [...active.executionRoadmap].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
            const last = sorted[sorted.length - 1];
            if (last?.endTime) {
                return combineDateAndTimeInKolkata(
                    active.scheduledDate || active.dateKey,
                    last.endTime
                ).scheduledStartAt;
            }
        }
        if (active.scheduledCompletionAt) {
            const parsed = active.scheduledCompletionAt instanceof Date
                ? active.scheduledCompletionAt
                : new Date(active.scheduledCompletionAt);
            if (!Number.isNaN(parsed.getTime())) {
                return parsed;
            }
        }
        // Fallback when only completionTimeOfDay + dateKey exist on snapshot
        if (active.completionTimeOfDay && (active.scheduledDate || active.dateKey)) {
            return combineDateAndTimeInKolkata(
                active.scheduledDate || active.dateKey,
                active.completionTimeOfDay
            ).scheduledStartAt;
        }
    }

    // Legacy or unrescheduled fallback: Issue.executionDetails.expectedStartDate + Proposal.executionRoadmap[last].endTime
    const expectedDate = issue.executionDetails?.expectedStartDate;
    if (expectedDate && Array.isArray(selectedProposalRoadmap) && selectedProposalRoadmap.length > 0) {
        const sorted = [...selectedProposalRoadmap].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        const last = sorted[sorted.length - 1];
        if (last?.endTime) {
            return combineDateAndTimeInKolkata(expectedDate, last.endTime).scheduledStartAt;
        }
    }

    throw new ApiError(
        HttpStatusCode.BAD_REQUEST,
        "Cannot determine scheduled completion time: active execution schedule roadmap or expected start date is invalid."
    );
}

/**
 * Resolves the authoritative scheduled start timestamp (Asia/Kolkata) from
 * activeSchedule (first roadmap item startTime) or fallback.
 */
export function resolveScheduledStartAt(
    issue: Pick<Issue, "executionDetails">,
    selectedProposalRoadmap?: ExecutionRoadmapItem[] | null
): Date | null {
    const active = issue.executionDetails?.activeSchedule;
    if (active) {
        if (active.executionRoadmap && active.executionRoadmap.length > 0 && (active.scheduledDate || active.dateKey)) {
            const sorted = [...active.executionRoadmap].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
            const first = sorted[0];
            if (first?.startTime) {
                return combineDateAndTimeInKolkata(
                    active.scheduledDate || active.dateKey,
                    first.startTime
                ).scheduledStartAt;
            }
        }
        if (active.scheduledStartAt) {
            const parsed = active.scheduledStartAt instanceof Date
                ? active.scheduledStartAt
                : new Date(active.scheduledStartAt);
            if (!Number.isNaN(parsed.getTime())) {
                return parsed;
            }
        }
    }

    const expectedDate = issue.executionDetails?.expectedStartDate;
    if (expectedDate && Array.isArray(selectedProposalRoadmap) && selectedProposalRoadmap.length > 0) {
        const sorted = [...selectedProposalRoadmap].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        const first = sorted[0];
        if (first?.startTime) {
            return combineDateAndTimeInKolkata(expectedDate, first.startTime).scheduledStartAt;
        }
    }

    return null;
}

export function formatScheduleInKolkata(date: Date): string {
    return (
        new Intl.DateTimeFormat("en-IN", {
            timeZone: CANONICAL_SCHEDULE_TIMEZONE,
            day: "2-digit",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
            hour12: true,
        }).format(date) + " IST"
    );
}

export function hasValidActiveSchedule(
    executionDetails?: IssueExecutionDetails
): boolean {
    const startAt = executionDetails?.activeSchedule?.scheduledStartAt;
    if (!startAt) return false;
    const parsed = startAt instanceof Date ? startAt : new Date(startAt);
    return !Number.isNaN(parsed.getTime());
}

/**
 * Backward-compatible read-time execution status derivation for legacy PLANNED issues.
 * Does not invent schedule timestamps.
 */
export function getEffectiveExecutionStatus(issue: Pick<Issue, "status" | "executionDetails">): ExecutionStatus | undefined {
    const explicit = issue.executionDetails?.executionStatus;
    if (explicit) {
        return explicit;
    }

    if (issue.status === IssueStatus.PLANNED) {
        if (
            issue.executionDetails?.actualStartedAt ||
            issue.executionDetails?.completionStatus === "PENDING" ||
            issue.executionDetails?.completionStatus === "APPROVED"
        ) {
            return ExecutionStatus.ONGOING;
        }
        return ExecutionStatus.UPCOMING;
    }

    return undefined;
}
