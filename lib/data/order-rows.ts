/**
 * Database rows -> the plain shapes the components take, shared by the server
 * loaders (lib/data/orders.ts, lib/data/staff-orders.ts) and the polls in the
 * browser (the order page and the board):
 *   my_orders()          -> MyOrder
 *   staff_orders()       -> StaffOrder
 *   staff_order_detail() -> StaffOrderDetail
 */
import type { MyOrder, OrderLine, PaymentEntry, PaymentState, StaffOrder, StaffOrderDetail } from "@/lib/orders/types";

/** A my_orders() row as PostgREST returns it (numeric may be a string or a number). */
export type MyOrderRow = {
  id: string;
  code: string;
  order_day: string;
  pickup_no: number;
  status: MyOrder["status"];
  pickup_at: string | null;
  payment_preference: MyOrder["paymentPreference"];
  note: string | null;
  total: string | number;
  placed_at: string;
  accepted_at: string | null;
  ready_at: string | null;
  completed_at: string | null;
  cancelled_at: string | null;
  cancel_reason: MyOrder["cancelReason"];
  cancel_note: string | null;
  updated_at: string;
  /** order_payment_status(); missing in rows from before Phase 4 */
  payment_status?: PaymentState["status"] | null;
  payment_method?: PaymentState["method"];
  lines: {
    id: string;
    dish_id: string;
    name: string;
    unit_price: string | number;
    quantity: number;
    line_total: string | number;
    note: string | null;
  }[];
};

export const money = (v: string | number): string => (typeof v === "number" ? v.toFixed(2) : v);

export function toMyOrder(r: MyOrderRow): MyOrder {
  return {
    id: r.id,
    code: r.code,
    orderDay: r.order_day,
    pickupNo: r.pickup_no,
    status: r.status,
    pickupAt: r.pickup_at,
    paymentPreference: r.payment_preference,
    note: r.note,
    total: money(r.total),
    placedAt: r.placed_at,
    acceptedAt: r.accepted_at,
    readyAt: r.ready_at,
    completedAt: r.completed_at,
    cancelledAt: r.cancelled_at,
    cancelReason: r.cancel_reason,
    cancelNote: r.cancel_note,
    updatedAt: r.updated_at,
    payment: { status: r.payment_status ?? "unpaid", method: r.payment_method ?? null },
    lines: (r.lines ?? []).map(
      (l): OrderLine => ({
        id: l.id,
        dishId: l.dish_id,
        name: l.name,
        unitPrice: money(l.unit_price),
        quantity: l.quantity,
        lineTotal: money(l.line_total),
        note: l.note,
      }),
    ),
  };
}


/** A staff_orders() row. */
export type StaffOrderRow = MyOrderRow & { customer_id: string; customer_name: string };

export function toStaffOrder(r: StaffOrderRow): StaffOrder {
  return { ...toMyOrder(r), customerId: r.customer_id, customerName: r.customer_name };
}

type PaymentEntryRow = {
  id: string;
  kind: PaymentEntry["kind"];
  method: PaymentEntry["method"];
  reference_no: string | null;
  amount: string | number;
  cash_received: string | number | null;
  change_due: string | number | null;
  recorded_by_name: string | null;
  recorded_at: string;
  note: string | null;
  voided_at: string | null;
  void_reason: string | null;
  /** Phase 5: may the signed-in staff member void it? */
  can_void?: boolean | null;
};

/** A staff_order_detail() row. */
export type StaffOrderDetailRow = StaffOrderRow & {
  accepted_by_name: string | null;
  completed_by_name: string | null;
  cancelled_by_name: string | null;
  cancelled_by_customer: boolean | null;
  payments: PaymentEntryRow[] | null;
};

const moneyOrNull = (v: string | number | null): string | null => (v === null ? null : money(v));

export function toStaffOrderDetail(r: StaffOrderDetailRow): StaffOrderDetail {
  return {
    ...toStaffOrder(r),
    acceptedByName: r.accepted_by_name,
    completedByName: r.completed_by_name,
    cancelledByName: r.cancelled_by_name,
    cancelledByCustomer: r.cancelled_by_customer ?? false,
    payments: (r.payments ?? []).map((p) => ({
      id: p.id,
      kind: p.kind,
      method: p.method,
      referenceNo: p.reference_no,
      amount: money(p.amount),
      cashReceived: moneyOrNull(p.cash_received),
      changeDue: moneyOrNull(p.change_due),
      recordedByName: p.recorded_by_name,
      recordedAt: p.recorded_at,
      note: p.note,
      voidedAt: p.voided_at,
      voidReason: p.void_reason,
      canVoid: p.can_void ?? false,
    })),
  };
}
