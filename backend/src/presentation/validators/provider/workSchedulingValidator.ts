import { z } from "zod";
import { uploadedFileSchema } from "../common/uploadedFileSchema.ts";
import { deriveScheduleFromDateAndRoadmap } from "../../../shared/utils/workSchedule.ts";

const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_HH_MM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const executionRoadmapItemInputSchema = z.object({
    id: z.string().trim().optional(),
    heading: z
        .string({ error: "Activity heading is required." })
        .trim()
        .min(1, "Activity heading is required.")
        .max(100, "Activity heading cannot exceed 100 characters."),
    description: z
        .string({ error: "Activity description is required." })
        .trim()
        .min(1, "Activity description is required.")
        .max(1000, "Activity description cannot exceed 1000 characters."),
    startTime: z
        .string({ error: "Start time is required." })
        .trim()
        .regex(TIME_HH_MM_REGEX, "Start time must be in 24-hour HH:mm format."),
    endTime: z
        .string({ error: "End time is required." })
        .trim()
        .regex(TIME_HH_MM_REGEX, "End time must be in 24-hour HH:mm format."),
    order: z.number().int().min(0),
});

export const requestPostponementSchema = z.object({
    reason: z
        .string({ error: "Postponement reason is required." })
        .trim()
        .min(10, "Postponement reason must be at least 10 characters.")
        .max(1000, "Postponement reason cannot exceed 1000 characters."),
    proofDocument: uploadedFileSchema,
    referencedScheduledStartAt: z
        .string()
        .datetime({ message: "Invalid referenced schedule timestamp." })
        .optional(),
});

export const rescheduleWorkSchema = z
    .object({
        scheduledDate: z
            .string({ error: "Replacement scheduled date is required." })
            .trim()
            .regex(DATE_ONLY_REGEX, "Date must be in YYYY-MM-DD format."),
        executionRoadmap: z
            .array(executionRoadmapItemInputSchema, {
                error: "Execution roadmap is required.",
            })
            .min(1, "Execution roadmap must contain at least one activity."),
    })
    .superRefine((data, ctx) => {
        try {
            const snapshot = deriveScheduleFromDateAndRoadmap({
                version: 1,
                scheduledDate: data.scheduledDate,
                executionRoadmap: data.executionRoadmap,
                source: "PROVIDER_RESCHEDULE",
                capturedAt: new Date(),
                capturedBy: "validation",
            });
            if (snapshot.scheduledStartAt.getTime() <= Date.now()) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    path: ["scheduledDate"],
                    message: "New schedule start date and time must be in the future.",
                });
            }
        } catch (err) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                path: ["executionRoadmap"],
                message: (err as Error).message || "Invalid replacement execution roadmap.",
            });
        }
    });

export const submitCompletionProofSchema = z.object({
    proofs: z
        .array(uploadedFileSchema, { error: "Completion proof photos are required." })
        .min(1, "At least one completion proof photo is required.")
        .max(10, "At most 10 completion proof photos are allowed."),
    description: z
        .string()
        .trim()
        .max(2000, "Completion description cannot exceed 2000 characters.")
        .optional(),
});
