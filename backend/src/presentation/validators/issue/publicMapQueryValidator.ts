import { z } from "zod";

export const publicMapQuerySchema = z.object({
    limit: z
        .string()
        .optional()
        .transform((val) => (val !== undefined && val !== "" ? Number.parseInt(val, 10) : 200))
        .refine((val) => Number.isInteger(val) && val >= 1 && val <= 500, {
            message: "Limit must be an integer between 1 and 500",
        }),
    statusGroup: z
        .enum(["ALL", "REPORTED", "VERIFIED", "IN_PROGRESS", "RESOLVED"])
        .optional(),
    category: z
        .string()
        .trim()
        .optional()
        .refine(
            (val) => !val || val === "ALL" || /^[a-f\d]{24}$/i.test(val),
            { message: "Invalid category filter identifier" }
        ),
});
