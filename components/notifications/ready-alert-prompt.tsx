"use client";
/**
 * "Get a notification when your order is ready?" (§5.6): shown on the order
 * page, so only after the customer has placed an order, never on a first
 * visit. Allow asks the browser for permission; Not now hides it. The answer
 * is remembered on this device (browser storage, wrapped in try/catch). It
 * never shows when the browser has no notifications or the customer has
 * already allowed or blocked them.
 */
import { BellRing } from "lucide-react";
import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";

export const PROMPT_STORAGE_KEY = "can2go.ready-alert.v1";

type Answer = "allowed" | "not-now";

const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function storedAnswer(): Answer | null {
  try {
    const v = window.localStorage.getItem(PROMPT_STORAGE_KEY);
    return v === "allowed" || v === "not-now" ? v : null;
  } catch {
    return null;
  }
}

function remember(answer: Answer) {
  try {
    window.localStorage.setItem(PROMPT_STORAGE_KEY, answer);
  } catch {
    // storage blocked: the prompt may come back next time
  }
  listeners.forEach((l) => l());
}

/** Should the prompt show on this device right now? (False on the server.) */
function shouldAsk(): boolean {
  if (typeof Notification === "undefined") return false;
  return Notification.permission === "default" && storedAnswer() === null;
}

export function ReadyAlertPrompt({ preview = false }: { preview?: boolean }) {
  const visible = useSyncExternalStore(subscribe, shouldAsk, () => false);
  if (!visible && !preview) return null;

  async function allow() {
    try {
      await Notification.requestPermission();
    } catch {
      // older browsers: nothing to do
    }
    remember("allowed");
  }

  return (
    <section
      aria-labelledby="ready-alert-title"
      data-testid="ready-alert-prompt"
      className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl bg-paper p-4 shadow-1 ring-1 ring-line"
    >
      <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-full bg-leaf-tint text-leaf">
        <BellRing className="size-5" />
      </span>
      <div className="min-w-0 flex-1 basis-48">
        <h2 id="ready-alert-title" className="font-semibold">
          Get a notification when your order is ready?
        </h2>
        <p className="text-sm text-muted">Your browser will ask once. You can change it in the browser settings.</p>
      </div>
      <div className="flex gap-2">
        <Button onClick={() => void allow()}>Allow</Button>
        <Button variant="secondary" onClick={() => remember("not-now")}>
          Not now
        </Button>
      </div>
    </section>
  );
}
