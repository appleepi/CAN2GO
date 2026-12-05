"use client";
/**
 * /staff/settings (admin, §5.9): online ordering (pause with a message), the
 * canteen's name and pickup counter, opening days and hours, and the limits.
 * Every value is a DEMO value until the canteen confirms it. The pause is its
 * own form because staff will also use it from the order board (Phase 4).
 */
import { useActionState, useState } from "react";
import { FormMessage } from "@/components/auth/auth-layout";
import { CheckboxField } from "@/components/ui/checkbox-field";
import { SubmitButton } from "@/components/ui/submit-button";
import { TextField } from "@/components/ui/text-field";
import type { SettingsEdit } from "@/lib/data/menu-staff";
import { IDLE, type FormAction } from "@/lib/forms";
import { SLOT_MINUTES, WEEKDAYS } from "@/lib/validation/menu";

type Props = { settings: SettingsEdit; saveAction: FormAction; pauseAction: FormAction };

export function SettingsForms({ settings, saveAction, pauseAction }: Props) {
  return (
    <div className="grid max-w-3xl gap-6">
      <PauseForm settings={settings} action={pauseAction} />
      <CanteenForm settings={settings} action={saveAction} />
    </div>
  );
}

function PauseForm({ settings, action }: { settings: SettingsEdit; action: FormAction }) {
  const [state, formAction] = useActionState(action, IDLE);
  const paused = settings.orderingPaused;
  const [message, setMessage] = useState(settings.pauseMessage ?? "");
  return (
    <section aria-labelledby="ordering-heading" className="rounded-xl bg-paper p-5 shadow-1 ring-1 ring-line">
      <h2 id="ordering-heading" className="text-xl font-semibold">
        Online ordering
      </h2>
      <p data-testid="ordering-state" className={paused ? "mt-1 font-semibold text-amber" : "mt-1 font-semibold text-leaf"}>
        {paused ? "Paused. Customers can see the menu but can't place orders." : "Open during opening hours."}
      </p>
      <form action={formAction} noValidate className="mt-4 space-y-4">
        <FormMessage status={state.status} message={state.message} />
        <input type="hidden" name="paused" value={String(!paused)} />
        {!paused && (
          <div>
            <TextField
              label="Message for customers (optional)"
              name="message"
              maxLength={120}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="e.g. The kitchen is catching up. Back at 12:30 PM."
              error={state.fieldErrors?.message}
            />
            <p className="mt-1 text-right text-sm text-muted tabular-nums">{message.length}/120</p>
          </div>
        )}
        <SubmitButton variant={paused ? "primary" : "danger-secondary"} pendingLabel="Saving…">
          {paused ? "Resume online ordering" : "Pause online ordering"}
        </SubmitButton>
      </form>
      {paused && settings.pauseMessage && (
        <p className="mt-3 text-sm text-muted">
          Message shown: &ldquo;{settings.pauseMessage}&rdquo;
        </p>
      )}
    </section>
  );
}

function CanteenForm({ settings: s, action }: { settings: SettingsEdit; action: FormAction }) {
  const [state, formAction] = useActionState(action, IDLE);
  const v = state.status === "error" ? (state.values ?? {}) : {};
  const e = state.fieldErrors ?? {};
  const num = (key: keyof SettingsEdit) => v[key] ?? String(s[key]);
  const dayOn = (day: number) => (v.canteenName !== undefined ? v[`day${day}`] === "on" : s.openDays.includes(day));

  return (
    <form action={formAction} noValidate className="space-y-6">
      <FormMessage status={state.status} message={state.message} />

      <section aria-labelledby="canteen-heading" className="space-y-5 rounded-xl bg-paper p-5 shadow-1 ring-1 ring-line">
        <h2 id="canteen-heading" className="text-xl font-semibold">
          The canteen
        </h2>
        <TextField label="Canteen name" name="canteenName" maxLength={80} defaultValue={v.canteenName ?? s.canteenName} error={e.canteenName} hint="On the ticket and receipts." />
        <TextField label="Pickup counter" name="pickupCounter" maxLength={120} defaultValue={v.pickupCounter ?? s.pickupCounter} error={e.pickupCounter} hint="Where customers show their pickup number." />
      </section>

      <section aria-labelledby="hours-heading" className="space-y-5 rounded-xl bg-paper p-5 shadow-1 ring-1 ring-line">
        <h2 id="hours-heading" className="text-xl font-semibold">
          Opening days and hours
        </h2>
        <fieldset>
          <legend className="text-sm font-semibold">Open on</legend>
          <div className="mt-1 grid grid-cols-2 gap-x-4 sm:grid-cols-4">
            {WEEKDAYS.map(([day, label]) => (
              <CheckboxField key={day} name={`day${day}`} label={label} defaultChecked={dayOn(day)} />
            ))}
          </div>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Opens at" name="openTime" type="time" step={300} defaultValue={v.openTime ?? s.openTime} error={e.openTime} />
          <TextField label="Closes at" name="closeTime" type="time" step={300} defaultValue={v.closeTime ?? s.closeTime} error={e.closeTime} />
        </div>
        <p className="text-sm text-muted">Asia/Manila time. Customers can order online only inside these hours, unless ordering is paused.</p>
      </section>

      <section aria-labelledby="limits-heading" className="space-y-5 rounded-xl bg-paper p-5 shadow-1 ring-1 ring-line">
        <h2 id="limits-heading" className="text-xl font-semibold">
          Orders and limits
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Orders in progress per customer" name="maxActiveOrders" inputMode="numeric" defaultValue={num("maxActiveOrders")} error={e.maxActiveOrders} />
          <TextField label="Different dishes per order" name="maxLinesPerOrder" inputMode="numeric" defaultValue={num("maxLinesPerOrder")} error={e.maxLinesPerOrder} />
          <TextField label="Most of one dish per order" name="maxQtyPerDish" inputMode="numeric" defaultValue={num("maxQtyPerDish")} error={e.maxQtyPerDish} />
          <TextField
            label="“Only N left” from"
            name="lowStockThreshold"
            inputMode="numeric"
            hint="Counted servings at or below this show “Only N left”."
            defaultValue={num("lowStockThreshold")}
            error={e.lowStockThreshold}
          />
          <div>
            <label htmlFor="slot" className="block text-sm font-semibold">
              Pickup slot length
            </label>
            <select
              id="slot"
              name="pickupSlotMinutes"
              defaultValue={num("pickupSlotMinutes")}
              className="mt-1.5 block min-h-11 w-full rounded-lg bg-paper px-3 text-base ring-1 ring-line-strong ring-inset"
            >
              {SLOT_MINUTES.map((m) => (
                <option key={m} value={m}>
                  {m} minutes
                </option>
              ))}
            </select>
          </div>
          <TextField label="Minimum lead time (minutes)" name="minLeadMinutes" inputMode="numeric" hint="How far ahead a pickup time must be." defaultValue={num("minLeadMinutes")} error={e.minLeadMinutes} />
          <TextField
            label="Default credit limit (₱)"
            name="defaultCreditLimit"
            inputMode="decimal"
            hint="For new credit accounts. ₱0 means no credit."
            defaultValue={v.defaultCreditLimit ?? s.defaultCreditLimit}
            error={e.defaultCreditLimit}
          />
        </div>
      </section>

      <section aria-labelledby="privacy-heading" className="space-y-5 rounded-xl bg-paper p-5 shadow-1 ring-1 ring-line">
        <h2 id="privacy-heading" className="text-xl font-semibold">
          Privacy
        </h2>
        <TextField
          label="Contact for personal data questions"
          name="privacyContact"
          maxLength={200}
          hint="Shown on the privacy notice, e.g. the canteen operator's email."
          defaultValue={v.privacyContact ?? s.privacyContact}
          error={e.privacyContact}
        />
      </section>

      <SubmitButton size="lg" pendingLabel="Saving…">
        Save settings
      </SubmitButton>
    </form>
  );
}
