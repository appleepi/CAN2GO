/**
 * Form schemas for accounts and customer records (§5.1).
 * Used by the Server Actions in lib/actions/; the database checks again.
 */
import { normalizePhMobile } from "@/lib/phone";
import { z } from "@/lib/zod";

export const CUSTOMER_TYPES = ["student", "employee", "visitor"] as const;
export type CustomerType = (typeof CUSTOMER_TYPES)[number];

/** The words people see for each customer type ("I am a…", §5.1). */
export const CUSTOMER_TYPE_LABEL: Record<CustomerType, string> = {
  student: "Student",
  employee: "Faculty or employee",
  visitor: "Visitor",
};

export const fullName = z
  .string({ error: "Enter your full name." })
  .trim()
  .min(2, "Enter your full name.")
  .max(120, "Keep the name under 120 characters.");

export const email = z
  .string({ error: "Enter your email address." })
  .trim()
  .toLowerCase()
  .max(254, "That email address is too long.")
  .pipe(z.email("Enter an email address like name@example.com."));

/** Optional; any common spelling; outputs +639XXXXXXXXX, or null when blank. */
export const optionalMobile = z
  .string()
  .trim()
  .optional()
  .transform((value, ctx) => {
    if (!value) return null;
    const normalized = normalizePhMobile(value);
    if (!normalized) {
      ctx.addIssue({ code: "custom", message: "Enter a Philippine mobile number, like 0917 000 0000, or leave it blank." });
      return z.NEVER;
    }
    return normalized;
  });

/** Optional student number: letters, digits and dashes (the same rule as the database). */
export const STUDENT_NO_PATTERN = /^[A-Z0-9][A-Z0-9-]{2,19}$/;

export const optionalStudentNo = z
  .string()
  .trim()
  .toUpperCase()
  .optional()
  .transform((value, ctx) => {
    if (!value) return null;
    if (!STUDENT_NO_PATTERN.test(value)) {
      ctx.addIssue({ code: "custom", message: "Use letters, numbers and dashes only, as on your school ID." });
      return z.NEVER;
    }
    return value;
  });

export const newPassword = z
  .string({ error: "Choose a password." })
  .min(8, "Use at least 8 characters.")
  .max(72, "Use at most 72 characters.");

/** An HTML checkbox sends "on" when ticked and nothing otherwise. */
const ticked = (message: string) => z.literal("on", { error: message });

export const registerSchema = z
  .object({
    fullName,
    email,
    password: newPassword,
    customerType: z.enum(CUSTOMER_TYPES, { error: "Choose what describes you." }),
    mobile: optionalMobile,
    studentNo: optionalStudentNo,
    consent: ticked("Tick the box to agree to the privacy notice. We can't create the account without it."),
  })
  // the student number is only kept for students (§5.1)
  .transform((v) => ({ ...v, studentNo: v.customerType === "student" ? v.studentNo : null }));

export const loginSchema = z.object({
  email,
  password: z.string({ error: "Enter your password." }).min(1, "Enter your password."),
});

export const forgotPasswordSchema = z.object({ email });

export const resetPasswordSchema = z
  .object({ password: newPassword, confirmPassword: z.string() })
  .refine((v) => v.password === v.confirmPassword, {
    message: "The two passwords don't match.",
    path: ["confirmPassword"],
  });

export const profileSchema = z.object({
  fullName,
  mobile: optionalMobile,
  studentNo: optionalStudentNo,
});

export const setRoleSchema = z.object({
  userId: z.uuid(),
  role: z.enum(["customer", "staff", "admin"]),
});

export const setActiveSchema = z.object({
  userId: z.uuid(),
  active: z.enum(["true", "false"]).transform((v) => v === "true"),
});

export const customerNoteSchema = z.object({
  customerId: z.uuid(),
  note: z.string().trim().max(1000, "Keep the note under 1,000 characters."),
});

/** The search box on /staff/customers (and /staff/users): trimmed, at most 100 characters. */
export function searchQuery(value: unknown): string {
  return typeof value === "string" ? value.trim().slice(0, 100) : "";
}
