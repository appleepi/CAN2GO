/**
 * /staff/orders/[code]/receipt as staff see it: a toolbar (back to the order,
 * the paper size, Print) that never prints, and the receipt. The paper size
 * sets the @page rule: 80 mm thermal paper or A4 portrait.
 */
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { cx } from "@/lib/cx";
import { formatPickupNo } from "@/lib/orders/status";
import type { StaffOrderDetail } from "@/lib/orders/types";
import { PrintButton } from "./print-button";
import { Receipt, settlementOf, type Paper } from "./receipt";

const PAGE_RULE: Record<Paper, string> = {
  // 80 mm roll: 72 mm printable; the driver cuts after the content
  "80mm": "@page { size: 80mm 297mm; margin: 4mm; }",
  a4: "@page { size: A4 portrait; margin: 15mm; }",
};

type Props = {
  order: StaffOrderDetail;
  canteen: { canteenName: string; pickupCounter: string };
  paper: Paper;
  /** the page's own path, for the paper links (the gallery uses its own) */
  basePath: string;
};

export function ReceiptScreen({ order, canteen, paper, basePath }: Props) {
  const unpaid = !settlementOf(order);
  return (
    <div className="min-h-dvh bg-canvas px-4 py-6 print:bg-white print:p-0">
      <style>{PAGE_RULE[paper]}</style>
      <div data-print-hide className="mx-auto mb-5 flex max-w-3xl flex-wrap items-center justify-between gap-3">
        <Link href={`/staff/orders/${order.code}`} className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-red-deep">
          <ArrowLeft aria-hidden className="size-4" />
          Order #{formatPickupNo(order.pickupNo)}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <nav aria-label="Paper size" className="flex rounded-lg bg-paper p-1 shadow-1 ring-1 ring-line">
            {(["80mm", "a4"] as const).map((p) => (
              <Link
                key={p}
                href={`${basePath}?paper=${p}`}
                aria-current={p === paper ? "page" : undefined}
                className={cx("flex min-h-10 items-center rounded-md px-3 font-semibold", p === paper ? "bg-ink text-white" : "text-ink hover:bg-canvas")}
              >
                {p === "80mm" ? "80 mm" : "A4"}
              </Link>
            ))}
          </nav>
          <PrintButton />
        </div>
        <h1 className="sr-only">Receipt for order #{formatPickupNo(order.pickupNo)}</h1>
        {unpaid && <p className="w-full font-semibold text-chili">This order isn&apos;t paid yet, so the receipt says &quot;Not paid yet&quot;.</p>}
      </div>
      <div className={cx("mx-auto bg-paper shadow-2 ring-1 ring-line print:shadow-none print:ring-0", paper === "80mm" ? "max-w-[80mm] p-[4mm] print:max-w-none print:p-0" : "max-w-[210mm] p-[15mm] print:max-w-none print:p-0")}>
        <Receipt order={order} canteen={canteen} paper={paper} />
      </div>
    </div>
  );
}
