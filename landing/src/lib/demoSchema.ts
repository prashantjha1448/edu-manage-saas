import { z } from "zod";

export const BOARD_OPTIONS = ["CBSE", "ICSE", "IB", "State Board", "Other"] as const;

export const demoRequestSchema = z.object({
  schoolName: z
    .string()
    .trim()
    .min(2, "Enter your school name (at least 2 characters).")
    .max(150, "School name must be 150 characters or fewer."),
  board: z.enum(BOARD_OPTIONS, {
    error: "Select your school board.",
  }),
  city: z
    .string()
    .trim()
    .min(2, "Enter your city.")
    .max(80, "City must be 80 characters or fewer."),
  state: z
    .string()
    .trim()
    .min(2, "Enter your state or union territory.")
    .max(80, "State must be 80 characters or fewer."),
  contactName: z
    .string()
    .trim()
    .min(2, "Enter your full name.")
    .max(120, "Name must be 120 characters or fewer."),
  contactDesignation: z
    .string()
    .trim()
    .min(2, "Enter your role at the school.")
    .max(80, "Role must be 80 characters or fewer."),
  contactEmail: z
    .string()
    .trim()
    .email("Enter a valid email address.")
    .max(150, "Email must be 150 characters or fewer."),
  contactPhone: z
    .string()
    .trim()
    .min(10, "Enter a valid phone number (at least 10 digits).")
    .max(20, "Phone number must be 20 characters or fewer."),
  studentCountEstimate: z
    .string()
    .trim()
    .optional()
    .refine(
      (val) => !val || (/^\d+$/.test(val) && Number(val) > 0 && Number(val) <= 100000),
      "Enter a valid student count between 1 and 100,000."
    ),
  message: z
    .string()
    .trim()
    .max(1500, "Notes must be 1,500 characters or fewer.")
    .optional(),
  /** Spam honeypot: hidden from real users & assistive tech; must stay empty */
  companyWebsite: z.string().max(200).optional(),
});

export type DemoRequestInput = z.infer<typeof demoRequestSchema>;
