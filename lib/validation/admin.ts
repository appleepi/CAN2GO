/**
 * Form schema for /staff/data (plan §6): clearing demo data needs the admin to
 * type the confirmation word, so it can't happen by a stray tap. SQL checks
 * the admin role again (clear_demo_data).
 */
import { z } from "@/lib/zod";

export const CLEAR_DEMO_WORD = "CLEAR";

export const clearDemoSchema = z.object({
  confirm: z
    .string({ error: `Type ${CLEAR_DEMO_WORD} to confirm.` })
    .trim()
    .refine((v) => v === CLEAR_DEMO_WORD, `Type ${CLEAR_DEMO_WORD} in capital letters to confirm.`),
});
