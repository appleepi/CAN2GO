/**
 * The activity log in words, for /staff/activity (admin only, plan §6, §9).
 * The log keeps action keys, IDs and the change itself (D-24); this file turns
 * each row into a label ("Report run") and one short line ("Sales by day,
 * Mon, 23 Nov 2026 to Sun, 29 Nov 2026"). Pure functions, unit-tested.
 */
import { CANCEL_REASON_LABEL, STATUS_LABEL, type OrderStatus } from "@/lib/orders/status";
import { KIND_LABEL } from "@/lib/credit/words";
import { METHOD_LABEL } from "@/lib/orders/payment";
import { formatPeso } from "@/lib/money";
import { ROLE_LABEL } from "@/lib/labels";
import { rangeLabel } from "@/lib/reports/range";
import { REPORTS, isReportType } from "@/lib/reports/types";
import type { AppRole } from "@/lib/auth/access";

/** Every action the database writes, grouped for the filter, in the order people look for them. */
export const ACTION_GROUPS: { label: string; actions: Record<string, string> }[] = [
  {
    label: "Orders",
    actions: { "order.place": "Order placed", "order.status": "Order status changed" },
  },
  {
    label: "Payments and credit",
    actions: {
      "payment.record": "Payment recorded",
      "payment.void": "Entry voided",
      "credit.account": "Credit account changed",
    },
  },
  {
    label: "Menu and canteen",
    actions: {
      "dish.set_availability": "Availability changed",
      "dish.create": "Dish added",
      "dish.update": "Dish changed",
      "category.create": "Category added",
      "category.update": "Category changed",
      "ordering.pause": "Online ordering paused",
      "ordering.resume": "Online ordering resumed",
      "settings.update": "Settings changed",
    },
  },
  {
    label: "People",
    actions: {
      "user.set_role": "Role changed",
      "user.deactivate": "Account deactivated",
      "user.reactivate": "Account reactivated",
      "user.make_admin_script": "Made admin (make-admin script)",
      "customer.note_saved": "Staff note saved",
      "customer.note_cleared": "Staff note cleared",
      "customer.anonymize": "Customer details deleted",
    },
  },
  {
    label: "Reports and data",
    actions: { "report.run": "Report run", "demo.clear": "Demo data cleared" },
  },
];

export const ACTION_LABEL: Record<string, string> = Object.assign({}, ...ACTION_GROUPS.map((g) => g.actions));

export function isKnownAction(action: string): boolean {
  return Object.hasOwn(ACTION_LABEL, action);
}

/** "Order placed"; an unknown key is shown as it is, so nothing is ever hidden. */
export function actionLabel(action: string): string {
  return ACTION_LABEL[action] ?? action;
}

export type ActivityEntry = {
  id: string;
  createdAt: string;
  actorId: string | null;
  actorName: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  /** what it was about: order code, dish, category, customer or account name, report type */
  subject: string | null;
  details: Record<string, unknown>;
};

/** Who did it. No actor: the seed, a database trigger without a signed-in user, or the SQL editor. */
export function actorText(entry: Pick<ActivityEntry, "actorId" | "actorName">): string {
  if (entry.actorName) return entry.actorName;
  if (entry.actorId) return "Removed account";
  return "System (seed or SQL editor)";
}

const str = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : typeof v === "number" ? String(v) : null);
const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

function statusWord(v: unknown): string {
  const s = str(v);
  return s && s in STATUS_LABEL ? STATUS_LABEL[s as OrderStatus] : (s ?? "?");
}

function peso(v: unknown): string | null {
  const s = str(v);
  return s !== null && !Number.isNaN(Number(s)) ? formatPeso(s) : null;
}

function joinParts(parts: (string | null | undefined | false)[]): string {
  return parts.filter((p): p is string => typeof p === "string" && p !== "").join(" · ");
}

function reportText(subject: string | null, details: Record<string, unknown>): string {
  const type = subject ?? "";
  const title = isReportType(type) ? REPORTS[type].title : type || "Report";
  const from = str(details.from);
  const to = str(details.to);
  return from && to ? `${title}, ${rangeLabel({ from, to })}` : `${title} (balances now)`;
}

function creditAccountText(details: Record<string, unknown>): string {
  const to = obj(details.to);
  const from = obj(details.from);
  const now = to ? `limit ${peso(to.limit) ?? "?"}, ${str(to.status) ?? "?"}` : "";
  return from ? `limit ${peso(from.limit) ?? "?"}, ${str(from.status) ?? "?"} → ${now}` : `opened: ${now}`;
}

const COUNT_WORDS: Record<string, [string, string]> = {
  orders: ["order", "orders"],
  payments: ["ledger entry", "ledger entries"],
  credit_accounts: ["credit account", "credit accounts"],
  customers: ["customer", "customers"],
  dishes: ["dish", "dishes"],
  categories: ["category", "categories"],
};

/** "88 orders, 1 dish" from { orders: 88, dishes: 1, customers: 0 }. */
export function countsText(counts: unknown): string {
  const c = obj(counts);
  if (!c) return "";
  return Object.entries(c)
    .filter(([, n]) => typeof n === "number" && n > 0)
    .map(([k, n]) => {
      const [one, many] = COUNT_WORDS[k] ?? [k.replace(/_/g, " "), k.replace(/_/g, " ")];
      return `${n} ${n === 1 ? one : many}`;
    })
    .join(", ");
}

/** One short line about the entry, from the subject and the details (never personal data: the log has none). */
export function describeEntry(entry: Pick<ActivityEntry, "action" | "subject" | "details">): string {
  const d = entry.details ?? {};
  const subject = entry.subject;
  switch (entry.action) {
    case "order.place":
      return joinParts([subject, peso(d.total), d.pickup_no !== undefined && `pickup #${String(d.pickup_no).padStart(3, "0")}`]);
    case "order.status": {
      const reason = str(d.reason);
      const reasonText = reason && reason in CANCEL_REASON_LABEL ? CANCEL_REASON_LABEL[reason as keyof typeof CANCEL_REASON_LABEL] : reason;
      return joinParts([subject, `${statusWord(d.from)} → ${statusWord(d.to)}`, reasonText && `reason: ${reasonText}`]);
    }
    case "payment.record":
    case "payment.void": {
      const kind = str(d.kind);
      const method = str(d.method);
      return joinParts([
        subject,
        kind && kind in KIND_LABEL ? KIND_LABEL[kind as keyof typeof KIND_LABEL] : kind,
        method && method in METHOD_LABEL && method !== "credit" && method !== "adjustment" ? METHOD_LABEL[method as keyof typeof METHOD_LABEL] : null,
        peso(d.amount),
      ]);
    }
    case "credit.account":
      return joinParts([subject, creditAccountText(d)]);
    case "dish.set_availability": {
      const to = obj(d.to);
      if (!to) return subject ?? "";
      const servings = to.servings_left;
      return joinParts([
        subject,
        to.is_available === false ? "sold out" : "available",
        typeof servings === "number" ? `${servings} servings left` : null,
      ]);
    }
    case "dish.create":
      return joinParts([subject, peso(d.price)]);
    case "dish.update":
      return joinParts([
        subject,
        d.price !== undefined && `price ${peso(obj(d.price)?.from) ?? "?"} → ${peso(obj(d.price)?.to) ?? "?"}`,
        d.name_changed === true && "renamed",
        d.category_changed === true && "moved to another category",
        d.photo_changed === true && "photo changed",
        d.is_active === false && "hidden",
        d.is_active === true && "shown again",
      ]);
    case "user.set_role": {
      const role = (v: unknown) => (str(v) && str(v)! in ROLE_LABEL ? ROLE_LABEL[str(v) as AppRole] : (str(v) ?? "?"));
      return joinParts([subject, `${role(d.from)} → ${role(d.to)}`]);
    }
    case "settings.update": {
      const changed = Array.isArray(d.changed) ? d.changed.filter((x): x is string => typeof x === "string") : [];
      return changed.length > 0 ? `changed: ${changed.map((c) => c.replace(/_/g, " ")).join(", ")}` : "";
    }
    case "report.run":
      return reportText(subject, d);
    case "demo.clear": {
      const deleted = countsText(d.deleted);
      const kept = countsText(d.kept);
      return joinParts([deleted ? `deleted ${deleted}` : "nothing to delete", kept && `kept ${kept} (used by real orders)`]);
    }
    default:
      return subject ?? "";
  }
}
