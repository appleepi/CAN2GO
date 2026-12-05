"use client";
/**
 * A list that scrolls sideways on phones and wraps from 768 px (the `.scroll-row`
 * class in globals.css, D-104). It hides the scrollbar and fades the edge that
 * has more to show: data-more-start / data-more-end follow the scroll position
 * and the list's size. Before the script runs the end edge fades, which is the
 * common case on a phone; from 768 px the CSS ignores both.
 */
import { useEffect, useRef, useState, type ComponentProps } from "react";
import { cx } from "@/lib/cx";

export function ScrollRow({ className, children, ...props }: ComponentProps<"ul">) {
  const ref = useRef<HTMLUListElement>(null);
  const [more, setMore] = useState({ start: false, end: true });

  useEffect(() => {
    const list = ref.current;
    if (!list) return;
    const update = () => {
      const max = list.scrollWidth - list.clientWidth;
      const start = list.scrollLeft > 1;
      const end = list.scrollLeft < max - 1;
      setMore((m) => (m.start === start && m.end === end ? m : { start, end }));
    };
    update();
    list.addEventListener("scroll", update, { passive: true });
    const resize = new ResizeObserver(update);
    resize.observe(list);
    return () => {
      list.removeEventListener("scroll", update);
      resize.disconnect();
    };
  }, []);

  return (
    <ul
      ref={ref}
      data-more-start={more.start ? "" : undefined}
      data-more-end={more.end ? "" : undefined}
      className={cx("scroll-row", className)}
      {...props}
    >
      {children}
    </ul>
  );
}
