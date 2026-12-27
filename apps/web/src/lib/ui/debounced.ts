import { useEffect, useState } from "react";

/**
 * `value` once it has rested for `ms`: what is typed is sent once the viewer pauses, not one read
 * a letter.
 */
export function useDebounced<T>(value: T, ms: number) {
  const [later, setLater] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setLater(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return later;
}
