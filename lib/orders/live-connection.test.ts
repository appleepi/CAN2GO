import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BELL_POLL_MS, BOARD_POLL_MS, startLiveUpdates, type ChannelStatus, type LiveMode } from "./live-connection";

function harness(opts: { client?: boolean; visible?: () => boolean; pollMs?: number } = {}) {
  const modes: LiveMode[] = [];
  const poll = vi.fn();
  const leave = vi.fn();
  let report: (s: ChannelStatus) => void = () => undefined;
  const stop = startLiveUpdates({
    subscribe: (onStatus) => {
      report = onStatus;
      return opts.client === false ? null : leave;
    },
    poll,
    onMode: (m) => modes.push(m),
    isVisible: opts.visible,
    pollMs: opts.pollMs,
  });
  return { modes, poll, leave, stop, status: (s: ChannelStatus) => report(s) };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("startLiveUpdates (§8.4 fallback timing)", () => {
  it("goes live when the channel joins within 5 s, and doesn't poll", () => {
    const h = harness();
    vi.advanceTimersByTime(1_200);
    h.status("SUBSCRIBED");
    vi.advanceTimersByTime(60_000);
    expect(h.modes).toEqual(["connecting", "live"]);
    expect(h.poll).not.toHaveBeenCalled();
  });

  it("falls back to polling every 15 s when the channel hasn't joined after 5 s", () => {
    const h = harness();
    vi.advanceTimersByTime(4_999);
    expect(h.modes).toEqual(["connecting"]);
    vi.advanceTimersByTime(1);
    expect(h.modes).toEqual(["connecting", "polling"]);
    expect(h.poll).toHaveBeenCalledTimes(1); // at once
    vi.advanceTimersByTime(15_000);
    expect(h.poll).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(30_000);
    expect(h.poll).toHaveBeenCalledTimes(4);
  });

  it("polls when a live channel drops, and stops after it rejoins (one catch-up poll)", () => {
    const h = harness();
    h.status("SUBSCRIBED");
    h.status("CHANNEL_ERROR");
    expect(h.modes.at(-1)).toBe("polling");
    expect(h.poll).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(15_000);
    expect(h.poll).toHaveBeenCalledTimes(2);
    h.status("SUBSCRIBED");
    expect(h.modes.at(-1)).toBe("live");
    expect(h.poll).toHaveBeenCalledTimes(3); // catch-up
    vi.advanceTimersByTime(60_000);
    expect(h.poll).toHaveBeenCalledTimes(3);
  });

  it.each(["TIMED_OUT", "CLOSED", "CHANNEL_ERROR"] as const)("treats %s as a drop", (s) => {
    const h = harness();
    h.status(s);
    expect(h.modes).toEqual(["connecting", "polling"]);
  });

  it("polls from the start when there is no Supabase client", () => {
    const h = harness({ client: false });
    expect(h.modes).toEqual(["connecting", "polling"]);
    expect(h.poll).toHaveBeenCalledTimes(1);
  });

  it("skips polls while the tab is hidden", () => {
    let visible = false;
    const h = harness({ visible: () => visible });
    vi.advanceTimersByTime(5_000 + 30_000);
    expect(h.poll).not.toHaveBeenCalled();
    visible = true;
    vi.advanceTimersByTime(15_000);
    expect(h.poll).toHaveBeenCalledTimes(1);
  });

  it("stops everything: no polls, no mode changes, and it leaves the channel", () => {
    const h = harness();
    h.stop();
    expect(h.leave).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60_000);
    h.status("CLOSED"); // removeChannel reports CLOSED afterwards
    expect(h.poll).not.toHaveBeenCalled();
    expect(h.modes).toEqual(["connecting"]);
  });

  it("the board falls back to every 10 s and the bell to every 30 s (§8.4)", () => {
    expect([BOARD_POLL_MS, BELL_POLL_MS]).toEqual([10_000, 30_000]);
    const board = harness({ pollMs: BOARD_POLL_MS });
    board.status("CHANNEL_ERROR");
    expect(board.poll).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(30_000);
    expect(board.poll).toHaveBeenCalledTimes(4);
    board.stop();
    const bell = harness({ pollMs: BELL_POLL_MS });
    vi.advanceTimersByTime(5_000); // never joined
    expect(bell.modes).toEqual(["connecting", "polling"]);
    vi.advanceTimersByTime(60_000);
    expect(bell.poll).toHaveBeenCalledTimes(3);
    bell.stop();
  });
});
