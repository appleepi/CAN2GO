/**
 * /dev/ui: the design tokens and components with FIXTURE data (BUILD_ENV §4).
 * Development only. In production it answers 404 (plan §6).
 */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ForbiddenView } from "@/components/auth/forbidden-view";
import { LoginForm } from "@/components/auth/login-form";
import { RegisterForm } from "@/components/auth/register-form";
import { BbcLogo, SystemName } from "@/components/brand/logo";
import { MenuRow } from "@/components/menu/menu-row";
import { MenuLoadError } from "@/components/menu/menu-load-error";
import { CartBar } from "@/components/order/cart-bar";
import { Ticket } from "@/components/order/ticket";
import { CustomerShell } from "@/components/shell/customer-shell";
import { StaffShell } from "@/components/shell/staff-shell";
import { StatusLine } from "@/components/shell/status-line";
import { Button, ButtonLink } from "@/components/ui/button";
import { StatusChip } from "@/components/ui/status-chip";
import { TextField } from "@/components/ui/text-field";
import { COLOR_PAIRS, COLOR_TOKENS, ELEVATION_LEVELS, contrastRatio, tokenHex } from "@/lib/design/tokens";
import { cx } from "@/lib/cx";
import { FIXTURE_CART, FIXTURE_MENU_ROWS, FIXTURE_TICKETS } from "@/lib/fixtures/gallery";
import { previewAction } from "@/lib/fixtures/preview-actions";
import { formatPeso } from "@/lib/money";
import { ORDER_STATUSES } from "@/lib/orders/status";

export const metadata: Metadata = {
  title: "UI gallery (dev)",
  robots: { index: false, follow: false },
};

const SECTIONS = [
  ["colours", "Colours"],
  ["type", "Type"],
  ["buttons", "Buttons"],
  ["inputs", "Inputs"],
  ["chips", "Status chips"],
  ["tickets", "Ticket"],
  ["menu-rows", "Menu rows"],
  ["cart-bar", "Cart bar"],
  ["brand", "Brand"],
  ["customer-shell", "Customer shell"],
  ["staff-shell", "Staff shell"],
  ["account-forms", "Account forms"],
  ["forbidden", "403 page"],
  ["screens", "Signed-in screens"],
] as const;

/** Whole signed-in pages with fixture data: app/dev/ui/[screen]/page.tsx. */
const SCREEN_LINKS = [
  ["account", "My account (customer)"],
  ["account-unpaid", "My account with an unpaid order (payment voided)"],
  ["staff-board", "Order board (staff)"],
  ["staff-board-new", "Order board: a new order arrives"],
  ["staff-board-done", "Order board with Done today open"],
  ["staff-board-hand-over-cash", "Hand over: cash with change"],
  ["staff-board-hand-over-gcash", "Hand over: GCash with a reference"],
  ["staff-board-cancel", "Cancel order dialog"],
  ["staff-board-sold-out", "Quick sold-out panel"],
  ["staff-board-pause", "Pause online ordering"],
  ["staff-board-tiles-open", "Order board: dashboard with More figures open (phones)"],
  ["staff-report-sales", "Report: Sales by day"],
  ["staff-report-top-dishes", "Report: Top dishes"],
  ["staff-report-orders", "Report: Orders and wait times"],
  ["staff-report-payments", "Report: Payments and collections"],
  ["staff-report-credit", "Report: Credit balances"],
  ["staff-report-sales-empty", "Report: an empty week"],
  ["staff-report-range-error", "Report: a reversed date range"],
  ["staff-orders", "Order search (staff)"],
  ["staff-order", "Order details: Preparing, paid in advance"],
  ["staff-order-done", "Order details: picked up, cash with change"],
  ["customer-bell", "Menu with the bell (2 unread)"],
  ["notifications", "Notifications"],
  ["notifications-empty", "Notifications, none yet"],
  ["order-ready-toast", "Order page with the Ready pop-up"],
  ["order-prompt", "Order page asking about notifications"],
  ["staff-users", "Users (admin)"],
  ["staff-customers", "Customers (staff)"],
  ["staff-customer", "Customer detail (staff)"],
  ["staff-customer-unpaid", "Customer detail with an unpaid order (staff)"],
  ["forbidden-not-staff", "403, signed in as a customer"],
  ["forbidden-admin-only", "403, staff on an admin page"],
  ["menu", "Menu (open, seed-like data)"],
  ["menu-sheet", "Menu with the dish sheet open"],
  ["menu-sold-out-sheet", "Dish sheet of a sold-out dish"],
  ["menu-search", "Menu search: \u201crice\u201d"],
  ["menu-category", "Menu filtered to Desserts"],
  ["menu-empty-category", "An empty category"],
  ["menu-closed", "Menu while closed"],
  ["menu-paused", "Menu while online ordering is paused"],
  ["cart", "Cart with a sold-out line (signed out)"],
  ["cart-empty", "Empty cart"],
  ["checkout", "Checkout placeholder (signed in)"],
  ["staff-menu", "Availability panel (staff)"],
  ["staff-menu-admin", "Availability panel (admin)"],
  ["staff-dish-new", "Add a dish (admin)"],
  ["staff-dish-edit", "Edit a dish (admin)"],
  ["staff-categories", "Categories (admin)"],
  ["staff-settings", "Settings (admin)"],
] as const;

/** Swatch classes, written out so Tailwind sees them. */
const SWATCH: Record<string, string> = {
  ink: "bg-ink",
  muted: "bg-muted",
  canvas: "bg-canvas",
  paper: "bg-paper",
  white: "bg-white",
  well: "bg-well",
  line: "bg-line",
  "line-strong": "bg-line-strong",
  red: "bg-red",
  "red-deep": "bg-red-deep",
  "red-deeper": "bg-red-deeper",
  stub: "bg-stub",
  slat: "bg-slat",
  focus: "bg-focus",
  amber: "bg-amber",
  "amber-tint": "bg-amber-tint",
  achuete: "bg-achuete",
  "achuete-tint": "bg-achuete-tint",
  leaf: "bg-leaf",
  "leaf-tint": "bg-leaf-tint",
  "muted-tint": "bg-muted-tint",
  chili: "bg-chili",
  "chili-tint": "bg-chili-tint",
  mango: "bg-mango",
  "mango-tint": "bg-mango-tint",
  wood: "bg-wood",
  "wood-tint": "bg-wood-tint",
  kiwi: "bg-kiwi",
  "kiwi-tint": "bg-kiwi-tint",
  orange: "bg-orange",
  "orange-tint": "bg-orange-tint",
  coffee: "bg-coffee",
  "coffee-tint": "bg-coffee-tint",
  pink: "bg-pink",
  "pink-tint": "bg-pink-tint",
};

const TYPE_SCALE = [
  ["text-3xl", "2.5 rem", "Page titles"],
  ["text-2xl", "1.75 rem", "Section titles"],
  ["text-xl", "1.375 rem", "Card titles"],
  ["text-lg", "1.125 rem", "Lead text"],
  ["text-base", "1 rem", "Body"],
  ["text-sm", "0.875 rem", "Small print and labels"],
] as const;

export default function DevUiPage() {
  if (process.env.NODE_ENV === "production") notFound();

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <header>
        <h1 className="font-display text-3xl font-extrabold">CAN2GO UI gallery (BBC Cafe theme)</h1>
        <p className="mt-2 text-sm text-muted">Development only. Fixture data, DEMO values.</p>
        <nav aria-label="Gallery sections" className="mt-4">
          <ul className="flex flex-wrap gap-x-4">
            {SECTIONS.map(([id, label]) => (
              <li key={id}>
                <a href={`#${id}`} className="inline-flex min-h-11 items-center font-medium text-red-deep underline underline-offset-4">
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </header>

      <Section id="colours" title="Colours">
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {COLOR_TOKENS.map((t) => (
            <li key={t.name} className="flex items-center gap-3 rounded-xl bg-paper p-3 shadow-1 ring-1 ring-line">
              <span aria-hidden className={`size-12 shrink-0 rounded-lg ring-1 ring-line ${SWATCH[t.name]}`} />
              <span className="min-w-0">
                <span className="block font-semibold">
                  {t.name} <span className="font-normal text-muted tabular-nums">{t.hex}</span>
                </span>
                <span className="block text-sm text-muted">{t.role}</span>
              </span>
            </li>
          ))}
        </ul>
        <h3 className="mt-8 mb-3 text-lg font-semibold">Text pairs and their contrast (WCAG)</h3>
        <ul data-testid="color-pairs" className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {COLOR_PAIRS.map((p) =>
            p.min >= 4.5 ? (
              <li
                key={p.label}
                className="flex min-h-11 items-center justify-between gap-3 rounded-lg px-3 font-semibold ring-1 ring-line"
                style={{ color: tokenHex(p.fg), backgroundColor: tokenHex(p.bg) }}
              >
                <span>{p.label}</span>
                <span className="tabular-nums">{contrastRatio(tokenHex(p.fg), tokenHex(p.bg)).toFixed(2)}:1</span>
              </li>
            ) : (
              // Non-text pairs (3:1): shown as a 2 px sample, never as text.
              <li
                key={p.label}
                className="flex min-h-11 items-center justify-between gap-3 rounded-lg px-3 font-semibold text-ink ring-1 ring-line"
                style={{ backgroundColor: tokenHex(p.bg) }}
              >
                <span className="flex items-center gap-2">
                  <span aria-hidden className="size-5 rounded" style={{ boxShadow: `inset 0 0 0 2px ${tokenHex(p.fg)}` }} />
                  {p.label}
                </span>
                <span className="tabular-nums">{contrastRatio(tokenHex(p.fg), tokenHex(p.bg)).toFixed(2)}:1</span>
              </li>
            ),
          )}
        </ul>
      </Section>

      <Section id="elevation" title="Elevation (D-104)">
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-5">
          {ELEVATION_LEVELS.map((level) => (
            <li
              key={level.name}
              className={cx("rounded-xl p-4", level.name === "inset-shadow-well" ? "bg-well" : "bg-paper", level.name)}
            >
              <p className="font-semibold">{level.name}</p>
              <p className="mt-1 text-sm text-muted">{level.role}</p>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="type" title="Type">
        <div className="space-y-5 rounded-xl bg-paper p-5 shadow-1 ring-1 ring-line">
          <div>
            <p className="text-sm text-muted">Big Shoulders 800: pickup numbers, the wordmark, page titles, dashboard figures</p>
            <p className="mt-1 flex flex-wrap items-baseline gap-x-6 font-display font-extrabold">
              <span className="text-ticket-lg">047</span>
              <span className="text-ticket">047</span>
              <span className="text-3xl">Today&apos;s menu</span>
            </p>
          </div>
          <ul className="space-y-2">
            {TYPE_SCALE.map(([cls, size, use]) => (
              <li key={cls} className="flex flex-wrap items-baseline gap-x-4">
                <span className={`${cls} ${cls === "text-3xl" || cls === "text-2xl" ? "font-display font-extrabold" : "font-semibold"}`}>
                  {use}
                </span>
                <span className="text-sm text-muted">
                  {cls}, {size}
                </span>
              </li>
            ))}
          </ul>
          <p className="max-w-prose">
            Figtree for the interface and body text, at a line height of 1.5. Lines stay under 72 characters so
            they are easy to read on a phone and on the counter tablet.
          </p>
          <div>
            <p className="text-sm text-muted">Money uses tabular figures, right-aligned</p>
            <ul data-testid="money-column" className="mt-1 w-40 text-right font-semibold tabular-nums">
              {["75.00", "110.00", "1100.00", "9999.99"].map((m) => (
                <li key={m}>{formatPeso(m)}</li>
              ))}
            </ul>
          </div>
        </div>
      </Section>

      <Section id="buttons" title="Buttons">
        <div className="flex flex-wrap gap-3 rounded-xl bg-paper p-5 shadow-1 ring-1 ring-line">
          <Button>Place order</Button>
          <Button variant="secondary">Try again</Button>
          <Button variant="ghost">Details</Button>
          <Button variant="danger">Cancel order</Button>
          <Button variant="danger-secondary">Deactivate</Button>
          <Button disabled>Placing order</Button>
          <ButtonLink href="#buttons" variant="secondary">
            View my orders
          </ButtonLink>
          <Button size="lg">Mark ready</Button>
        </div>
      </Section>

      <Section id="inputs" title="Inputs">
        <div className="grid gap-5 rounded-xl bg-paper p-5 shadow-1 ring-1 ring-line sm:grid-cols-2">
          <TextField label="Full name" autoComplete="off" placeholder="Ana Reyes" />
          <TextField label="Mobile number (optional)" hint="Philippine mobile, e.g. 0917 000 0001" inputMode="tel" defaultValue="0917-000-0001" />
          <TextField label="Email" type="email" defaultValue="ana.reyes@" error="Enter an email address like name@example.com." />
          <TextField label="Order code" defaultValue="C2G-7KQ2MD" disabled />
        </div>
      </Section>

      <Section id="chips" title="Status chips (icon and word)">
        <div data-testid="chip-row" className="flex flex-wrap gap-2 rounded-xl bg-paper p-5 shadow-1 ring-1 ring-line">
          {ORDER_STATUSES.map((s) => (
            <StatusChip key={s} status={s} />
          ))}
        </div>
      </Section>

      <Section id="tickets" title="Ticket (Placed, Preparing, Ready, Picked up, Cancelled)">
        <ul data-testid="ticket-list" className="grid gap-6 lg:grid-cols-2">
          {FIXTURE_TICKETS.map((t) => (
            <li key={t.status}>
              <Ticket {...t} />
            </li>
          ))}
        </ul>
      </Section>

      <Section id="menu-rows" title="Menu rows (available, only 3 left, sold out)">
        <div className="max-w-3xl rounded-xl bg-paper px-4 shadow-1 ring-1 ring-line">
          <ul>
            {FIXTURE_MENU_ROWS.map((row) => (
              <MenuRow key={row.id} dish={row} />
            ))}
          </ul>
        </div>
      </Section>

      <Section id="cart-bar" title="Cart bar (sticky on the menu)">
        <div className="max-w-3xl overflow-hidden rounded-xl ring-1 ring-line">
          <CartBar count={FIXTURE_CART.count} total={FIXTURE_CART.total} href="#cart-bar" />
        </div>
      </Section>

      <Section id="brand" title="Brand: BBC Cafe, ordering by CAN2GO (D-108)">
        <div className="grid gap-3 sm:grid-cols-3">
          <BrandTile className="bg-paper" label="Wordmark on paper">
            <BbcLogo className="h-12" />
          </BrandTile>
          <BrandTile className="bg-canvas" label="Wordmark on the cream (the logo's own background)">
            <BbcLogo className="h-12" />
          </BrandTile>
          <BrandTile className="bg-ink" label="On ink (customer and staff headers)" dark>
            <span className="flex items-center gap-3">
              <BbcLogo tone="ink" className="h-9" />
              <SystemName tone="ink" className="border-l border-white/20 pl-3 text-xl" />
            </span>
          </BrandTile>
        </div>
        <div className="mt-3 grid gap-3 lg:grid-cols-2">
          <BrandTile className="bg-canvas" label="Lockup with the tagline box (large sizes only)">
            <BbcLogo variant="lockup" className="h-auto w-full max-w-md" />
          </BrandTile>
          <BrandTile className="bg-ink" label="Lockup on ink" dark>
            <BbcLogo variant="lockup" tone="ink" className="h-auto w-full max-w-md" />
          </BrandTile>
        </div>
        <div className="board slat-wall mt-3 rounded-xl px-5 py-8">
          <p className="font-display text-3xl font-extrabold">
            The slat <span className="text-red">wall</span>
          </p>
          <p className="mt-2 text-sm text-white/75">Behind the menu and sign-in titles and the footer: the cafe&apos;s wood slats, stained dark.</p>
        </div>
      </Section>

      <Section id="customer-shell" title="Customer shell (signed in, status line, bottom bar)">
        <div className="space-y-6">
          <Frame>
            <CustomerShell
              viewer={{ firstName: "Ana", unread: 2 }}
              statusLine={<StatusLine status={{ kind: "open", until: "5:00 PM" }} />}
              bottomBar={<CartBar count={FIXTURE_CART.count} total={FIXTURE_CART.total} href="#customer-shell" />}
            >
              <div className="mx-auto max-w-3xl px-4 pt-6 pb-8">
                <h2 className="font-display text-3xl font-extrabold">Today&apos;s menu</h2>
                <h3 className="mt-5 text-lg font-semibold">Rice meals</h3>
                <ul>
                  {FIXTURE_MENU_ROWS.slice(0, 3).map((row) => (
                    <MenuRow key={row.id} dish={row} />
                  ))}
                </ul>
              </div>
            </CustomerShell>
          </Frame>
          <div className="board grid gap-3 rounded-xl p-5 shadow-1">
            <p className="text-sm text-white/75">The other status lines (on the board, as in the shell)</p>
            <StatusLine status={{ kind: "closed", opensAt: "Monday at 7:00 AM" }} />
            <StatusLine status={{ kind: "paused", message: "Back at 1:00 PM." }} />
          </div>
          <Frame>
            <CustomerShell viewer={null}>
              <div className="mx-auto max-w-3xl px-4 pt-6 pb-8">
                <h2 className="font-display text-3xl font-extrabold">Today&apos;s menu</h2>
                <div className="mt-5">
                  <MenuLoadError />
                </div>
              </div>
            </CustomerShell>
          </Frame>
        </div>
      </Section>

      <Section id="staff-shell" title="Staff shell (admin; top navigation from 768 px, bottom navigation on phones)">
        <Frame>
          <StaffShell role="admin" userName="Demo Owner" current="home">
            <div className="mx-auto max-w-7xl px-4 py-6">
              <h2 className="font-display text-3xl font-extrabold">Order board</h2>
              <p className="mt-2 max-w-prose text-muted">The dashboard tiles and the live board; see the Order board screens below.</p>
            </div>
          </StaffShell>
        </Frame>
      </Section>

      <Section id="account-forms" title="Account forms (preview actions save nothing)">
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-xl bg-paper p-5 shadow-1 ring-1 ring-line">
            <h3 className="mb-4 text-lg font-semibold">Sign in, with the generic error</h3>
            <LoginForm action={previewAction} initialState={{ status: "error", message: "Email or password is wrong.", values: { email: "ana.reyes@example.com" } }} />
          </div>
          <div className="rounded-xl bg-paper p-5 shadow-1 ring-1 ring-line">
            <h3 className="mb-4 text-lg font-semibold">Create an account, with field errors</h3>
            <RegisterForm
              action={previewAction}
              initialState={{
                status: "error",
                message: "Check the highlighted fields.",
                fieldErrors: {
                  mobile: "Enter a Philippine mobile number, like 0917 000 0000, or leave it blank.",
                  consent: "Tick the box to agree to the privacy notice. We can't create the account without it.",
                },
                values: { fullName: "Ana Reyes", email: "ana.reyes@example.com", customerType: "student", mobile: "0917 000", studentNo: "2026-00001" },
              }}
            />
          </div>
        </div>
      </Section>

      <Section id="forbidden" title="403 page (signed out)">
        <Frame>
          <CustomerShell viewer={null}>
            <ForbiddenView reason="signed-out" from="/staff/users" />
          </CustomerShell>
        </Frame>
      </Section>

      <Section id="screens" title="Signed-in screens (fixture data)">
        <ul className="grid gap-2 sm:grid-cols-2">
          {SCREEN_LINKS.map(([slug, label]) => (
            <li key={slug}>
              <a href={`/dev/ui/${slug}`} className="inline-flex min-h-11 items-center font-medium text-red-deep underline underline-offset-4">
                {label}
              </a>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-4 border-t border-line py-10">
      <h2 id={`${id}-title`} className="mb-5 font-display text-2xl font-extrabold">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** A dashed preview boundary, so the page inside keeps its own look (shell height trimmed). */
function Frame({ children }: { children: ReactNode }) {
  return <div className="border-2 border-dashed border-line-strong [&>div]:min-h-0">{children}</div>;
}

function BrandTile({ className, label, dark, children }: { className: string; label: string; dark?: boolean; children: ReactNode }) {
  return (
    <div className={`flex min-h-28 flex-col justify-between gap-4 rounded-xl p-5 ring-1 ring-line ${className}`}>
      {children}
      <p className={`text-sm ${dark ? "text-white" : "text-muted"}`}>{label}</p>
    </div>
  );
}
