import { z } from "zod";
import { Types } from "mongoose";

export const addPrivateIssueMembersValidator = z.object({
    userIds: z
        .array(
            z
                .string({ message: "User ID must be a string" })
                .trim()
                .refine((val) => Types.ObjectId.isValid(val), {
                    message: "Invalid user ID format",
                })
        )
        .min(1, "Please select at least one user to add")
        .max(20, "You can add at most 20 members in a single request"),
});
