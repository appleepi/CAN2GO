/**
 * /staff/orders/[code]/receipt (staff and admin, §5.7, §6): the printable
 * receipt, on 80 mm thermal paper (?paper=80mm, the default) or A4 (?paper=a4).
 */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ReceiptScreen } from "@/components/staff/receipt/receipt-screen";
import { Notice } from "@/components/ui/notice";
import { loadCanteenInfo } from "@/lib/data/menu";
import { loadOrderDetail } from "@/lib/data/staff-orders";
import { requireStaff } from "@/lib/data/viewer";
import { orderCode } from "@/lib/validation/orders";
import { FALLBACK_CANTEEN } from "@/lib/brand";

export const metadata: Metadata = { title: "Receipt" };

export default async function ReceiptPage({ params, searchParams }: PageProps<"/staff/orders/[code]/receipt">) {
  await requireStaff("/staff/orders/[code]/receipt");
  const code = orderCode(decodeURIComponent((await params).code));
  if (!code) notFound();
  const paper = (await searchParams).paper === "a4" ? "a4" : "80mm";
  const [loaded, info] = await Promise.all([loadOrderDetail(code), loadCanteenInfo()]);
  if (loaded.ok && !loaded.data) notFound();
  if (!loaded.ok || !loaded.data) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-8">
        <h1 className="font-display text-3xl font-extrabold">Receipt</h1>
        <Notice tone="error" className="mt-6">
          The order didn&apos;t load. Check your connection, then reload the page.
        </Notice>
      </div>
    );
  }
  const canteen = info ?? FALLBACK_CANTEEN;
  return <ReceiptScreen order={loaded.data} canteen={canteen} paper={paper} basePath={`/staff/orders/${code}/receipt`} />;
}
