import ApiError from "./apiError.ts";
import { HttpStatusCode } from "../enums/HttpStatusCode.ts";

const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_WITH_TZ_REGEX = /^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:?\d{2})$/i;

/**
 * Parses a date-only string ("YYYY-MM-DD"), timezone-qualified ISO string, or Date
 * into a UTC midnight Date without local timezone shifts.
 */
export function parseDateOnlyToUtcMidnight(input: Date | string): Date {
    if (input instanceof Date) {
        if (Number.isNaN(input.getTime())) {
            throw new ApiError(HttpStatusCode.BAD_REQUEST, "Invalid expected start date.");
        }
        return new Date(
            Date.UTC(input.getUTCFullYear(), input.getUTCMonth(), input.getUTCDate())
        );
    }

    if (typeof input !== "string" || !input.trim()) {
        throw new ApiError(HttpStatusCode.BAD_REQUEST, "Expected start date is required.");
    }

    const trimmed = input.trim();
    const match = DATE_ONLY_REGEX.exec(trimmed);
    if (match) {
        const year = Number(match[1]);
        const month = Number(match[2]);
        const day = Number(match[3]);
        const utcDate = new Date(Date.UTC(year, month - 1, day));
        if (
            utcDate.getUTCFullYear() !== year ||
            utcDate.getUTCMonth() !== month - 1 ||
            utcDate.getUTCDate() !== day
        ) {
            throw new ApiError(HttpStatusCode.BAD_REQUEST, "Invalid expected start date.");
        }
        return utcDate;
    }

    if (ISO_WITH_TZ_REGEX.test(trimmed)) {
        const parsed = new Date(trimmed);
        if (Number.isNaN(parsed.getTime())) {
            throw new ApiError(HttpStatusCode.BAD_REQUEST, "Invalid expected start date.");
        }
        return new Date(
            Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate())
        );
    }

    throw new ApiError(
        HttpStatusCode.BAD_REQUEST,
        "Invalid expected start date format. Use YYYY-MM-DD."
    );
}

export function getTodayUtcMidnight(now: Date = new Date()): Date {
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

export function formatUtcDateOnly(date: Date): string {
    return date.toISOString().slice(0, 10);
}
