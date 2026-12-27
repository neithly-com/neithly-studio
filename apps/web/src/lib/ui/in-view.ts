import { useEffect, useState } from "react";

/**
 * Whether an element is on screen, or close to it: a ref callback to put on it, and the answer. A
 * list of hundreds of rows reads the state of the visible ones only. Where the browser has no
 * `IntersectionObserver` (an old engine, a test environment without one) every element counts as seen: nothing is
 * held back.
 */
export function useInView<T extends Element>() {
  const observable = typeof IntersectionObserver !== "undefined";
  const [node, watch] = useState<T | null>(null);
  const [inView, setInView] = useState(!observable);
  useEffect(() => {
    if (node === null || !observable) return;
    // A screen away, so that what scrolls in is read before it is seen.
    const observer = new IntersectionObserver(
      (entries) => setInView(entries.at(-1)?.isIntersecting ?? false),
      { rootMargin: "300px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [node, observable]);
  return [watch, inView] as const;
}
