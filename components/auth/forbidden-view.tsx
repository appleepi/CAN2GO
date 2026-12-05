/**
 * The 403 page content (NFR-02, BR-5, §12). Rendered by app/forbidden.tsx for
 * every refused /staff request: proxy.ts rewrites to /access-denied, which
 * calls forbidden(); staff pages call forbidden() too when their own check fails.
 * It always offers a sign-in link, and a way back to the menu.
 */
import { Lock } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import type { ForbiddenReason } from "@/lib/auth/access";

/** "generic": the fallback page, which doesn't know who is signed in. */
export type ForbiddenViewReason = ForbiddenReason | "generic";

const COPY: Record<ForbiddenViewReason, { title: string; body: string }> = {
  generic: {
    title: "You can't open this page",
    body: "This page is for canteen staff, and some staff pages are for the owner only. Sign in with an account that has access.",
  },
  "signed-out": {
    title: "Staff sign-in needed",
    body: "This page is for canteen staff. Sign in with your staff account to continue.",
  },
  "not-staff": {
    title: "This page is for canteen staff",
    body: "Your account doesn't have staff access. If you work at the canteen, ask the owner to check your account.",
  },
  "admin-only": {
    title: "Only the owner can open this page",
    body: "Users, settings and the activity log are for the canteen owner (admin). Your staff account can use the other staff pages.",
  },
};

type Props = {
  reason: ForbiddenViewReason;
  /** the page that was asked for, to come back to after signing in */
  from: string;
};

export function ForbiddenView({ reason, from }: Props) {
  const { title, body } = COPY[reason];
  const signIn = `/login?next=${encodeURIComponent(from)}`;
  return (
    <div data-testid="forbidden" data-reason={reason} className="mx-auto max-w-lg px-4 py-12 text-center sm:py-20">
      <span aria-hidden className="mx-auto flex size-14 items-center justify-center rounded-full bg-paper text-ink shadow-1 ring-1 ring-line">
        <Lock className="size-6" />
      </span>
      <p className="mt-5 text-sm font-semibold text-muted">Error 403: access denied</p>
      <h1 className="mt-2 font-display text-3xl font-extrabold">{title}</h1>
      <p className="mx-auto mt-3 max-w-prose text-muted">{body}</p>
      <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
        {(reason === "signed-out" || reason === "generic") && (
          <>
            <ButtonLink href={signIn}>Sign in</ButtonLink>
            <ButtonLink href="/" variant="secondary">
              Go to the menu
            </ButtonLink>
          </>
        )}
        {reason === "not-staff" && (
          <>
            <ButtonLink href="/">Back to the menu</ButtonLink>
            <ButtonLink href={signIn} variant="secondary">
              Sign in with another account
            </ButtonLink>
          </>
        )}
        {reason === "admin-only" && (
          <>
            <ButtonLink href="/staff">Back to staff home</ButtonLink>
            <ButtonLink href={signIn} variant="secondary">
              Sign in as the owner
            </ButtonLink>
          </>
        )}
      </div>
    </div>
  );
}
