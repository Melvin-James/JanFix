import { z } from "zod";

export const activityRegistrationSchema = z.object({
  phoneNumber: z
    .string({ message: "Phone number is required" })
    .trim()
    .min(10, "Phone number must be at least 10 digits")
    .max(15, "Phone number cannot exceed 15 characters")
    .regex(
      /^(\+91[\s-]?)?[0]?[6-9]\d{9}$|^[0-9]{10}$/,
      "Please enter a valid 10-digit mobile phone number"
    ),
});

export type ActivityRegistrationFormData = z.infer<typeof activityRegistrationSchema>;
