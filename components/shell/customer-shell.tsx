/**
 * The customer shell (§6, §11): header with the cafe's logo and, in small type,
 * the ordering system's name (D-108), the canteen status-line slot, the bell
 * slot and the account menu; a sticky bottom-bar slot for the main action (the
 * cart bar on the menu); a footer with the cafe's name and tagline.
 *
 * The account menu links only to pages that exist (sign in, register, my
 * orders, notifications, account, help, privacy, sign out). The bell shows
 * for signed-in customers (an unread count is passed); with a user id it is
 * live (NotificationBell: Realtime + polling, pop-ups).
 */
import { Menu } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { BbcLogo } from "@/components/brand/logo";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { MenuButton, type MenuLink } from "@/components/ui/menu-button";
import { StickyHeader } from "./sticky-header";
import { BRAND } from "@/lib/brand";
import type { AppNotification } from "@/lib/notifications/live";

export type CustomerViewer = {
  firstName: string;
  /** active staff or admin: the menu links to the staff pages */
  isStaff?: boolean;
  /** unread notifications; the bell shows only when this is set */
  unread?: number;
  /** the signed-in user, for the live bell (Realtime filter); fixtures leave it out */
  userId?: string;
  /** the server's time when the page was made (only newer notifications pop up) */
  since?: string;
  /** fixtures: pop-ups to show */
  previewToasts?: AppNotification[];
} | null;

type CustomerShellProps = {
  viewer: CustomerViewer;
  /** the canteen status line (<StatusLine />), or null when it isn't known */
  statusLine?: ReactNode;
  /** a title band under the header, on the same board (the menu, the sign-in pages) */
  hero?: ReactNode;
  /** sticky bottom bar, e.g. <CartBar /> */
  bottomBar?: ReactNode;
  children: ReactNode;
};

const SIGNED_OUT_LINKS: MenuLink[] = [
  { label: "Sign in", href: "/login" },
  { label: "Create an account", href: "/register" },
  { label: "How ordering works", href: "/help" },
  { label: "Privacy notice", href: "/privacy" },
];

function signedInLinks(isStaff: boolean): MenuLink[] {
  return [
    { label: "My orders", href: "/orders" },
    { label: "Notifications", href: "/notifications" },
    { label: "My account", href: "/account" },
    ...(isStaff ? [{ label: "Staff pages", href: "/staff" }] : []),
    { label: "How ordering works", href: "/help" },
    { label: "Privacy notice", href: "/privacy" },
  ];
}

export function CustomerShell({ viewer, statusLine, hero, bottomBar, children }: CustomerShellProps) {
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only z-40 rounded-lg bg-paper px-4 py-2 font-semibold text-red-deep focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      {/* Only the top bar sticks (the status line scrolls away): on a phone the
          menu's category bar pins under it, and both together stay small. */}
      {/* The ink band (D-106): the same board as the staff header, so the
          customer side opens on the canteen's signage, not a blank white bar. */}
      <StickyHeader className="board sticky top-0 z-30">
        <div className="mx-auto flex h-16 max-w-3xl items-center gap-2 px-4">
          <Link href="/" aria-label={`${BRAND.name}, today's menu`} className="flex min-h-11 shrink-0 items-center rounded-lg">
            <BbcLogo tone="ink" alt="" eager className="h-9" />
          </Link>
          {/* The ordering system, in small type beside the cafe's brand (D-108) */}
          <p className="border-l border-white/20 pl-3 text-sm leading-tight text-white/75">
            <span className="block">Order ahead</span>{" "}
            <span className="block">
              with <span className="font-semibold text-white">{BRAND.system}</span>
            </span>
          </p>
          <div className="ml-auto flex items-center gap-1">
            {viewer && viewer.unread !== undefined && (
              <NotificationBell unread={viewer.unread} userId={viewer.userId} since={viewer.since} previewToasts={viewer.previewToasts} />
            )}
            <MenuButton
              label="Account menu"
              heading={viewer ? `Signed in as ${viewer.firstName}` : undefined}
              links={viewer ? signedInLinks(!!viewer.isStaff) : SIGNED_OUT_LINKS}
              footer={viewer ? <SignOutButton /> : undefined}
              buttonClassName="text-white hover:bg-white/10"
            >
              <Menu aria-hidden className="size-6" />
            </MenuButton>
          </div>
        </div>
      </StickyHeader>
      {statusLine && (
        <div data-slot="status-line" className="board border-t border-white/10">
          <div className="mx-auto max-w-3xl px-4 py-2">{statusLine}</div>
        </div>
      )}
      {/* @container: the menu's pinned category bar spans the full width with cqw units */}
      <main id="main" className="@container flex-1">
        {hero}
        {children}
      </main>
      {bottomBar && <div className="sticky bottom-0 z-20">{bottomBar}</div>}
      <CustomerFooter />
    </div>
  );
}

/** The cafe's sign-off: its name and tagline on the slat wall (D-108). */
function CustomerFooter() {
  return (
    <footer className="board slat-wall mt-12 print:hidden">
      <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-6">
        <BbcLogo tone="ink" alt={BRAND.name} className="h-10" />
        <div className="text-sm text-white/75">
          <p className="font-semibold text-white">{BRAND.tagline}</p>
          <p>
            {BRAND.business}, {BRAND.place}
          </p>
          <p>
            Order ahead with <span className="font-semibold text-white">{BRAND.system}</span>
          </p>
        </div>
      </div>
    </footer>
  );
}
