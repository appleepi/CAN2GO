/**
 * proxy.ts rewrites refused /staff page requests here (NFR-02, D-17). The page
 * always calls forbidden(), so Next.js answers with HTTP status 403 and renders
 * app/forbidden.tsx. connection() makes it render per request (never cached),
 * because the message depends on who is signed in.
 */
import { forbidden } from "next/navigation";
import { connection } from "next/server";

export default async function AccessDenied(): Promise<never> {
  await connection();
  forbidden();
}
