/**
 * /staff (staff and admin, §5.5, §5.8): the dashboard tiles ("Today so
 * far", staff_dashboard()) above the order board. The board itself is a
 * client component kept up to date by Realtime with a polling fallback; this
 * page loads today's orders, the canteen status (for the pause switch), the
 * dishes (for the quick sold-out panel) and the dashboard. If the dashboard
 * doesn't load, the board still shows (it is the main thing on this page).
 */
import type { Metadata } from "next";
import { BackendNote } from "@/components/shell/backend-note";
import { DashboardTiles } from "@/components/staff/board/dashboard-tiles";
import { OrderBoard } from "@/components/staff/board/order-board";
import { StaffFrame } from "@/components/staff/staff-frame";
import { Notice } from "@/components/ui/notice";
import { cancelOrderAction, handOverAction, recordPaymentAction, setOrderStatusAction } from "@/lib/actions/board";
import { customerCreditAction } from "@/lib/actions/credit";
import { setAvailabilityAction, setOrderingPausedAction } from "@/lib/actions/menu";
import { loadStaffMenu } from "@/lib/data/menu-staff";
import { loadDashboard } from "@/lib/data/reports";
import { loadBoard } from "@/lib/data/staff-orders";
import { requireStaff } from "@/lib/data/viewer";

export const metadata: Metadata = { title: "Order board" };

const ACTIONS = {
  setStatus: setOrderStatusAction,
  cancel: cancelOrderAction,
  handOver: handOverAction,
  recordPayment: recordPaymentAction,
  loadCredit: customerCreditAction,
};

export default async function StaffBoardPage() {
  const viewer = await requireStaff("/staff");
  const [board, menu, dashboard] = await Promise.all([loadBoard(), loadStaffMenu(null), loadDashboard()]);

  return (
    <StaffFrame viewer={viewer} current="home">
      {board.ok ? (
        <OrderBoard
          initialOrders={board.data.orders}
          day={board.data.day}
          now={board.data.now}
          status={board.data.status}
          dishes={menu.ok ? menu.data.dishes : []}
          actions={ACTIONS}
          pauseAction={setOrderingPausedAction}
          availabilityAction={setAvailabilityAction}
          dashboard={dashboard.ok ? <DashboardTiles data={dashboard.data} /> : null}
        />
      ) : (
        <div className="mx-auto max-w-7xl px-4 py-8">
          <h1 className="font-display text-3xl font-extrabold">Order board</h1>
          <Notice tone="error" className="mt-6">
            The orders didn&apos;t load. Check your connection, then reload the page.
          </Notice>
          {board.reason === "not_configured" && <BackendNote />}
        </div>
      )}
    </StaffFrame>
  );
}
