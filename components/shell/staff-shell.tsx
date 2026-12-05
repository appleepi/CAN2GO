/**
 * The staff shell (§6, §11): an ink band with top navigation on tablets and
 * desktops, and a bottom navigation bar on phones. Hiding links is only a
 * convenience: /staff answers 403 on the server (§12).
 *
 * The navigation lists only pages that exist, so there are no 404 links. Each
 * phase adds its pages here (Orders, Menu, Payments, Reports, Settings, ...).
 */
import {
  ChartBar,
  Database,
  Ellipsis,
  History,
  LayoutGrid,
  ReceiptText,
  Settings,
  UserCog,
  UserRound,
  Users,
  UtensilsCrossed,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { BbcLogo, SystemName } from "@/components/brand/logo";
import { MenuButton, type MenuLink } from "@/components/ui/menu-button";
import { cx } from "@/lib/cx";
import { StickyHeader } from "./sticky-header";

export type StaffSection =
  | "home"
  | "orders"
  | "payments"
  | "menu"
  | "customers"
  | "reports"
  | "users"
  | "settings"
  | "activity"
  | "data";

/** secondary: an admin tool used rarely; on wide screens it sits in the "More" menu, not the bar. */
type NavItem = { id: StaffSection; label: string; href: string; icon: LucideIcon; adminOnly?: boolean; secondary?: boolean };

export const STAFF_NAV: NavItem[] = [
  { id: "home", label: "Board", href: "/staff", icon: LayoutGrid },
  { id: "orders", label: "Orders", href: "/staff/orders", icon: ReceiptText },
  { id: "payments", label: "Payments", href: "/staff/payments", icon: Wallet },
  { id: "menu", label: "Menu", href: "/staff/menu", icon: UtensilsCrossed },
  { id: "customers", label: "Customers", href: "/staff/customers", icon: Users },
  { id: "reports", label: "Reports", href: "/staff/reports/sales", icon: ChartBar },
  { id: "users", label: "Users", href: "/staff/users", icon: UserCog, adminOnly: true },
  { id: "settings", label: "Settings", href: "/staff/settings", icon: Settings, adminOnly: true },
  { id: "activity", label: "Activity log", href: "/staff/activity", icon: History, adminOnly: true, secondary: true },
  { id: "data", label: "Demo data", href: "/staff/data", icon: Database, adminOnly: true, secondary: true },
];

/** The phone's bottom bar holds up to 5 items; past that, 4 plus "More". */
const PHONE_MAX = 5;

/**
 * Tablets (768 px up to 1279 px) fit 6 links in the top bar, or 5 plus "More";
 * the rest go in "More". From 1280 px every main link fits and "More" holds
 * only the secondary admin tools (NFR-04: no overflow at 768 px).
 */
const TABLET_MAX = 6;

const ACCOUNT_LINKS: MenuLink[] = [
  { label: "My account", href: "/account" },
  { label: "Customer view", href: "/" },
];

type StaffShellProps = {
  role: "staff" | "admin";
  userName: string;
  current: StaffSection;
  children: ReactNode;
};

export function StaffShell({ role, userName, current, children }: StaffShellProps) {
  const nav = STAFF_NAV.filter((item) => !item.adminOnly || role === "admin");
  const phoneMain = nav.length <= PHONE_MAX ? nav : nav.slice(0, PHONE_MAX - 1);
  const phoneMore = nav.slice(phoneMain.length);
  const moreLinks: MenuLink[] = phoneMore.map(({ label, href }) => ({ label, href }));
  const moreCurrent = phoneMore.some((item) => item.id === current);
  const columns = phoneMain.length + (phoneMore.length > 0 ? 1 : 0);

  const barItems = nav.filter((item) => !item.secondary);
  const secondary = nav.filter((item) => item.secondary);
  const tabletInline = barItems.length <= TABLET_MAX && secondary.length === 0 ? TABLET_MAX : TABLET_MAX - 1;
  const tabletMore = [...barItems.slice(tabletInline), ...secondary];
  const toLinks = (items: NavItem[]): MenuLink[] => items.map(({ label, href }) => ({ label, href }));
  const moreButtonClass = (items: NavItem[]) =>
    cx(
      "gap-1.5 px-3 font-semibold text-white hover:bg-white/10",
      items.some((item) => item.id === current) && "underline decoration-red decoration-3 underline-offset-8",
    );

  return (
    <div className="flex min-h-dvh flex-col bg-canvas print:min-h-0 print:bg-white">
      <a
        href="#main"
        className="sr-only z-40 rounded-lg bg-paper px-4 py-2 font-semibold text-red-deep focus:not-sr-only focus:absolute focus:top-2 focus:left-2 print:hidden"
      >
        Skip to content
      </a>
      {/* Sticky from 768 px (phones navigate with the bottom bar); shadow once scrolled (D-104) */}
      <StickyHeader className="z-30 bg-ink text-white md:sticky md:top-0 print:hidden">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-6 px-4">
          {/* The staff side is the ordering system: CAN2GO, under the cafe's logo (D-108) */}
          <Link href="/staff" aria-label="CAN2GO staff, order board" className="flex min-h-11 shrink-0 items-center gap-3 rounded-lg">
            <BbcLogo tone="ink" alt="" eager className="h-8" />
            {/* 768–1023 px: the tablet nav needs the room; the link still says "CAN2GO staff" */}
            <SystemName tone="ink" className="border-l border-white/20 pl-3 text-xl md:max-lg:hidden" />
          </Link>
          <nav aria-label="Staff" className="hidden md:block">
            <ul className="flex items-center gap-1">
              {barItems.map((item, index) => (
                <li key={item.id} className={index >= tabletInline ? "hidden xl:block" : undefined}>
                  <Link
                    href={item.href}
                    aria-current={item.id === current ? "page" : undefined}
                    className={cx(
                      "flex min-h-11 items-center rounded-lg px-3 font-semibold hover:bg-white/10",
                      item.id === current && "underline decoration-red decoration-3 underline-offset-8",
                    )}
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
              {tabletMore.length > 0 && (
                <li className="xl:hidden">
                  <MenuButton label="More staff pages" links={toLinks(tabletMore)} buttonClassName={moreButtonClass(tabletMore)}>
                    More
                  </MenuButton>
                </li>
              )}
              {secondary.length > 0 && (
                <li className="hidden xl:block">
                  <MenuButton label="More staff pages" links={toLinks(secondary)} buttonClassName={moreButtonClass(secondary)}>
                    More
                  </MenuButton>
                </li>
              )}
            </ul>
          </nav>
          <div className="ml-auto">
            <MenuButton
              label={`Staff account menu, ${userName}`}
              heading={`${userName}, ${role === "admin" ? "admin" : "staff"}`}
              links={ACCOUNT_LINKS}
              footer={<SignOutButton />}
              buttonClassName="gap-2 px-2 text-white hover:bg-white/10"
            >
              <UserRound aria-hidden className="size-6" />
              <span className="hidden font-semibold lg:inline">{userName}</span>
            </MenuButton>
          </div>
        </div>
      </StickyHeader>

      <main id="main" className="flex-1">
        {children}
      </main>

      <nav aria-label="Staff" className="sticky bottom-0 z-20 border-t border-line bg-paper shadow-up md:hidden print:hidden">
        <ul className="grid" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
          {phoneMain.map((item) => (
            <li key={item.id}>
              <BottomLink item={item} current={item.id === current} />
            </li>
          ))}
          {phoneMore.length > 0 && <li>
            <MenuButton
              className="w-full"
              label="More staff pages"
              links={moreLinks}
              placement="up"
              buttonClassName={cx(
                "h-16 w-full flex-col gap-0.5 text-sm font-semibold",
                moreCurrent ? "text-red-deep" : "text-muted",
              )}
            >
              <Ellipsis aria-hidden className="size-6" />
              More
            </MenuButton>
          </li>}
        </ul>
      </nav>
    </div>
  );
}

function BottomLink({ item, current }: { item: NavItem; current: boolean }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={current ? "page" : undefined}
      className={cx(
        "flex h-16 flex-col items-center justify-center gap-0.5 border-t-3 text-sm font-semibold",
        current ? "border-red-deep text-red-deep" : "border-transparent text-muted hover:text-ink",
      )}
    >
      <Icon aria-hidden className="size-6" />
      {item.label}
    </Link>
  );
}
