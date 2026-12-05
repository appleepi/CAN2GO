/** How ordering works (§6, §7): order, pickup number, notified when ready, pay at the counter or charge to an account. */
import type { Metadata } from "next";
import { Bell, ClipboardList, HandCoins, Ticket } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { ProseSection } from "@/components/content/prose-section";
import { CustomerPage } from "@/components/shell/customer-page";
import { ButtonLink } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "How ordering works",
  description: "Order ahead from the canteen, get a pickup number and know when your food is ready.",
};

const STEPS: Array<{ icon: typeof Bell; title: string; body: ReactNode }> = [
  {
    icon: ClipboardList,
    title: "Order from the menu",
    body: "Pick your dishes from today's menu. Sold-out dishes are greyed out. At checkout, choose as soon as possible or a pickup time later today. You need an account to order; browsing doesn't.",
  },
  {
    icon: Ticket,
    title: "Get your pickup number",
    body: "Your order gets a pickup number, like #047, and a ticket you can open any time from My orders. You can still cancel while it says Placed.",
  },
  {
    icon: Bell,
    title: "We tell you when it's ready",
    body: "Your ticket shows each step: Placed, Preparing, Ready for pickup. When it turns yellow and says Ready for pickup, your food is waiting.",
  },
  {
    icon: HandCoins,
    title: "Pick it up and pay",
    body: "Show your pickup number at the counter. Pay in cash, GCash, Maya or by bank transfer. If the canteen has given you a credit account, you can charge it to your account instead.",
  },
];

export default function HelpPage() {
  return (
    <CustomerPage>
      <article className="mx-auto max-w-2xl px-4 pt-8 pb-14">
        <h1 className="font-display text-3xl font-extrabold">How ordering works</h1>
        <p className="mt-2 max-w-prose text-lg text-muted">Order ahead on your phone, skip the line, and pick up when your number is ready.</p>

        <ol className="mt-8 space-y-4">
          {STEPS.map((step, i) => {
            const Icon = step.icon;
            return (
              <li key={step.title} className="flex gap-4 rounded-xl bg-paper p-4 shadow-1 ring-1 ring-line sm:p-5">
                <span aria-hidden className="flex size-11 shrink-0 items-center justify-center rounded-full bg-ink text-stub">
                  <Icon className="size-5" />
                </span>
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold">
                    <span className="font-display text-xl font-extrabold tabular-nums">{i + 1}.</span> {step.title}
                  </h2>
                  <p className="mt-1 max-w-prose text-ink">{step.body}</p>
                </div>
              </li>
            );
          })}
        </ol>

        <div className="mt-10 max-w-prose space-y-8">
          <ProseSection title="Questions">
            <p>
              Ask the staff at the counter. To see how the canteen uses your details, read the{" "}
              <Link href="/privacy" className="font-semibold text-red-deep underline underline-offset-2">
                privacy notice
              </Link>
              .
            </p>
          </ProseSection>
        </div>

        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <ButtonLink href="/">See today&apos;s menu</ButtonLink>
          <ButtonLink href="/register" variant="secondary">
            Create an account
          </ButtonLink>
        </div>
      </article>
    </CustomerPage>
  );
}
