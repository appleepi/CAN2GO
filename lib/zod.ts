/**
 * The one place the app imports zod from (ESLint enforces it).
 *
 * jitless: zod 4 compiles object schemas with `new Function` when it can, and
 * probes for that on first use. The Content-Security-Policy has no
 * 'unsafe-eval' in production (D-09), so the probe would be reported as a CSP
 * violation. jitless skips the probe; validation is the same.
 */
import { z } from "zod";

z.config({ jitless: true });

export { z };
export type { ZodError } from "zod";
