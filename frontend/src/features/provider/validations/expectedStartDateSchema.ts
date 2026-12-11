import { z } from "zod";
import { getTodayDateInputValue } from "../../../utils/date";

const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

function isValidCalendarDate(dateStr: string): boolean {
  const match = DATE_ONLY_REGEX.exec(dateStr);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = new Date(Date.UTC(year, month - 1, day));
  return (
    utc.getUTCFullYear() === year &&
    utc.getUTCMonth() === month - 1 &&
    utc.getUTCDate() === day
  );
}

export const expectedStartDateSchema = z.object({
  expectedStartDate: z
    .string()
    .trim()
    .min(1, "Expected work-start date is required.")
    .refine(isValidCalendarDate, {
      message: "Please enter a valid calendar date.",
    })
    .refine((value) => value >= getTodayDateInputValue(), {
      message: "Expected start date cannot be in the past.",
    }),
});

export type ExpectedStartDateFormData = z.infer<typeof expectedStartDateSchema>;
