import { z } from "zod";
import { getTodayUtcMidnight, parseDateOnlyToUtcMidnight } from "../../../shared/utils/dateOnly.ts";

export const submitExpectedStartDateSchema = z.object({
    expectedStartDate: z
        .string({ error: "Expected start date is required." })
        .trim()
        .min(1, "Expected start date is required.")
        .superRefine((val, ctx) => {
            try {
                const parsed = parseDateOnlyToUtcMidnight(val);
                if (parsed.getTime() < getTodayUtcMidnight().getTime()) {
                    ctx.addIssue({
                        code: z.ZodIssueCode.custom,
                        message: "Expected start date cannot be in the past.",
                    });
                }
            } catch (err) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    message: (err as Error).message || "Invalid expected start date.",
                });
            }
        }),
});
