/** /staff/orders (staff and admin, §5.5): order search and history. */
import type { Metadata } from "next";
import { OrdersFilter, OrdersList } from "@/components/staff/orders/orders-list";
import { StaffFrame } from "@/components/staff/staff-frame";
import { StaffPageHeader } from "@/components/staff/staff-page-header";
import { Notice } from "@/components/ui/notice";
import { loadCanteenStatus } from "@/lib/data/menu";
import { searchOrders } from "@/lib/data/staff-orders";
import { requireStaff } from "@/lib/data/viewer";
import { manilaDay } from "@/lib/time";
import { parseOrderSearch } from "@/lib/validation/board";

export const metadata: Metadata = { title: "Orders" };

export default async function StaffOrdersPage({ searchParams }: PageProps<"/staff/orders">) {
  const viewer = await requireStaff("/staff/orders");
  const status = await loadCanteenStatus();
  const today = manilaDay(status?.now ?? new Date());
  const search = parseOrderSearch(await searchParams, today);
  const loaded = await searchOrders(search);

  return (
    <StaffFrame viewer={viewer} current="orders">
      <div className="mx-auto max-w-6xl px-4 py-8">
        <StaffPageHeader title="Orders" intro="Find an order by pickup number, code or customer. Today's orders are shown first." />
        <div className="mt-6">
          <OrdersFilter action="/staff/orders" query={search.query} day={search.dayParam} status={search.status} />
        </div>
        <div className="mt-4">
          {loaded.ok ? (
            <OrdersList orders={loaded.data} hasFilters={!!search.query || !!search.status || search.day !== today} />
          ) : (
            <Notice tone="error">The orders didn&apos;t load. Check your connection, then reload the page.</Notice>
          )}
        </div>
      </div>
    </StaffFrame>
  );
}
