"use client";
/**
 * Is a sticky element pinned? True once the page has scrolled and the
 * element's top has reached `top` px from the viewport's top (where its
 * `sticky top-…` holds it). Used to give sticky bars their shadow only when
 * something actually scrolls under them (D-104). Checked at most once a frame.
 */
import { useEffect, useState, type RefObject } from "react";

export function usePinned(ref: RefObject<HTMLElement | null>, top = 0): boolean {
  const [pinned, setPinned] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let frame = 0;
    const check = () => {
      frame = 0;
      setPinned(window.scrollY > 0 && el.getBoundingClientRect().top <= top + 0.5);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(check);
    };
    check();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(frame);
    };
  }, [ref, top]);

  return pinned;
}
