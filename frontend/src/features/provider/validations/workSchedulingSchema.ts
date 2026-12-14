import { z } from "zod";
import {
  findRoadmapOverlapError,
  parseTimeToMinutes,
  roadmapItemFormSchema,
} from "./proposalValidationSchema";

const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_HH_MM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;
const IST_OFFSET_MS = 330 * 60 * 1000;

export function parseKolkataScheduleToMs(dateStr: string, timeStr: string): number | null {
  const dMatch = DATE_ONLY_REGEX.exec(dateStr);
  const tMatch = TIME_HH_MM_REGEX.exec(timeStr);
  if (!dMatch || !tMatch) return null;

  const year = Number(dMatch[1]);
  const month = Number(dMatch[2]);
  const day = Number(dMatch[3]);
  const hour = Number(tMatch[1]);
  const minute = Number(tMatch[2]);

  const checkDate = new Date(Date.UTC(year, month - 1, day));
  if (
    checkDate.getUTCFullYear() !== year ||
    checkDate.getUTCMonth() !== month - 1 ||
    checkDate.getUTCDate() !== day
  ) {
    return null;
  }

  return Date.UTC(year, month - 1, day, hour, minute, 0, 0) - IST_OFFSET_MS;
}

export const postponementRequestSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(10, "Postponement reason must be at least 10 characters.")
    .max(1000, "Postponement reason cannot exceed 1000 characters."),
});

export type PostponementRequestFormData = z.infer<typeof postponementRequestSchema>;

export const rescheduleWorkSchema = z
  .object({
    scheduledDate: z
      .string()
      .trim()
      .min(1, "Replacement scheduled date is required.")
      .regex(DATE_ONLY_REGEX, "Please enter a valid date."),
    executionRoadmap: z
      .array(roadmapItemFormSchema)
      .min(1, "At least one execution roadmap activity is required"),
  })
  .superRefine((data, ctx) => {
    const overlapError = findRoadmapOverlapError(data.executionRoadmap);
    if (overlapError) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["executionRoadmap"],
        message: overlapError,
      });
      return;
    }

    const sorted = [...data.executionRoadmap].sort(
      (a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime)
    );
    const first = sorted[0];
    if (!first) return;

    const ms = parseKolkataScheduleToMs(data.scheduledDate, first.startTime);
    if (ms === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["scheduledDate"],
        message: "Invalid date or roadmap start time combination.",
      });
      return;
    }
    if (ms <= Date.now()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["scheduledDate"],
        message: "Replacement start date and first activity start time must be in the future (IST).",
      });
    }
  });

export type RescheduleWorkFormData = z.infer<typeof rescheduleWorkSchema>;

export const completionSubmissionSchema = z.object({
  description: z
    .string()
    .trim()
    .max(2000, "Completion remarks cannot exceed 2000 characters.")
    .optional(),
});

export type CompletionSubmissionFormData = z.infer<typeof completionSubmissionSchema>;
