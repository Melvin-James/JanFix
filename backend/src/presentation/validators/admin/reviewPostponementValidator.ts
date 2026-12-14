import { z } from "zod";

export const reviewPostponementSchema = z.object({
    decision: z.enum(["APPROVE", "REJECT"], {
        error: "Decision must be APPROVE or REJECT.",
    }),
    decisionMessage: z
        .string({ error: "An explanatory decision message is required." })
        .trim()
        .min(5, "Decision message must be at least 5 characters.")
        .max(1000, "Decision message cannot exceed 1000 characters."),
});
