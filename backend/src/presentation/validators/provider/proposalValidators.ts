import { z } from "zod";
import { ProposalFundingType } from "../../../domain/enums/ProposalFundingType.ts";

const budgetItemInputSchema = z.object({
    heading: z
        .string()
        .trim()
        .min(1, "Budget item heading is required")
        .max(100, "Budget item heading cannot exceed 100 characters"),
    amountRupees: z
        .coerce
        .number()
        .positive("Amount must be greater than 0")
        .optional(),
    amountPaise: z
        .coerce
        .number()
        .positive("Amount must be greater than 0")
        .optional(),
}).refine(
    (data) => (data.amountRupees !== undefined && data.amountRupees > 0) || (data.amountPaise !== undefined && data.amountPaise > 0),
    { message: "A positive amount in rupees or paise is required", path: ["amountRupees"] }
);

const roadmapItemInputSchema = z.object({
    heading: z
        .string()
        .trim()
        .min(1, "Roadmap activity heading is required")
        .max(100, "Activity heading cannot exceed 100 characters"),
    description: z
        .string()
        .trim()
        .min(1, "Roadmap activity description is required")
        .max(1000, "Activity description cannot exceed 1000 characters"),
    startTime: z
        .string()
        .trim()
        .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Start time must be in HH:mm format (e.g. 08:30)"),
    endTime: z
        .string()
        .trim()
        .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "End time must be in HH:mm format (e.g. 10:00)"),
    order: z.coerce.number().optional(),
});

const ngoDetailsInputSchema = z
    .object({
        requiresFunding: z.boolean({
            error: "Please specify whether funding is required",
        }),
        participationMode: z.enum(["TEAM_ONLY", "OPEN_COMMUNITY"], {
            error: "Participation mode must be TEAM_ONLY or OPEN_COMMUNITY",
        }),
        expectedParticipants: z.unknown().optional(),
        requiresCommunityChat: z.boolean({
            error: "Please specify whether community chat is requested",
        }),
    })
    .transform((data, ctx) => {
        if (data.participationMode === "TEAM_ONLY") {
            return {
                requiresFunding: data.requiresFunding,
                participationMode: data.participationMode,
                expectedParticipants: undefined,
                requiresCommunityChat: data.requiresCommunityChat,
            };
        }

        if (
            data.expectedParticipants === undefined ||
            data.expectedParticipants === null ||
            data.expectedParticipants === ""
        ) {
            return {
                requiresFunding: data.requiresFunding,
                participationMode: data.participationMode,
                expectedParticipants: undefined,
                requiresCommunityChat: data.requiresCommunityChat,
            };
        }

        const parsed = z.coerce
            .number()
            .int("Expected participants must be a positive integer")
            .positive("Expected participants must be a positive integer")
            .safeParse(data.expectedParticipants);

        if (!parsed.success) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message:
                    parsed.error.issues[0]?.message ||
                    "Expected participants must be a positive integer",
                path: ["expectedParticipants"],
            });
            return z.NEVER;
        }

        return {
            requiresFunding: data.requiresFunding,
            participationMode: data.participationMode,
            expectedParticipants: parsed.data,
            requiresCommunityChat: data.requiresCommunityChat,
        };
    });

const proposalBaseSchema = z.object({
    fundingType: z
        .enum([ProposalFundingType.COMMUNITY_FUNDING, ProposalFundingType.NGO_OWN_FUNDING])
        .optional(),
    estimatedTeamSize: z
        .coerce
        .number()
        .int("Team size must be an integer")
        .positive("Team size must be at least 1 person"),
    estimatedDurationHours: z
        .coerce
        .number()
        .positive("Duration must be greater than 0 hours"),
    budgetItems: z.array(budgetItemInputSchema),
    executionRoadmap: z
        .array(roadmapItemInputSchema)
        .min(1, "At least one roadmap item is required"),
    ngoDetails: ngoDetailsInputSchema.optional(),
});

function isExplicitlySelfFunded(data: {
    fundingType?: ProposalFundingType | undefined;
    ngoDetails?: { requiresFunding?: boolean } | undefined;
}): boolean {
    return (
        data.fundingType === ProposalFundingType.NGO_OWN_FUNDING ||
        (data.fundingType !== ProposalFundingType.COMMUNITY_FUNDING &&
            data.ngoDetails?.requiresFunding === false)
    );
}

export const submitProposalSchema = proposalBaseSchema.superRefine((data, ctx) => {
    if (!isExplicitlySelfFunded(data) && data.budgetItems.length === 0) {
        ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "At least one budget item is required",
            path: ["budgetItems"],
        });
    }
});

export const updateProposalSchema = proposalBaseSchema.partial().superRefine((data, ctx) => {
    if (data.budgetItems !== undefined && data.budgetItems.length === 0) {
        const explicitlySelfFunded = isExplicitlySelfFunded(data);
        const explicitlyRequiresBudget =
            data.fundingType === ProposalFundingType.COMMUNITY_FUNDING ||
            data.ngoDetails?.requiresFunding === true;

        if (!explicitlySelfFunded && explicitlyRequiresBudget) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: "At least one budget item is required",
                path: ["budgetItems"],
            });
        }
    }
});

