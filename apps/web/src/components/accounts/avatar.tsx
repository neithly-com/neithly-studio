import { useState } from "react";

import { cn } from "#src/lib/utils";

/** The first letters of a name: two words give two letters, one word gives one. */
export function initialsOf(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? [words[0], words.at(-1)] : [words[0]];
  return letters
    .map((word) => (word ? (Array.from(word)[0] ?? "") : ""))
    .join("")
    .toLocaleUpperCase();
}

const SIZES = {
  sm: "size-5 text-[0.625rem]",
  md: "size-8 text-xs",
  lg: "size-16 text-xl",
} as const;

/**
 * The picture of a person (ADR 0061): their image, or their initials when they have none or it
 * does not load. Decorative: the name is always written beside it, so a screen reader skips it.
 */
export function Avatar({
  name,
  url,
  size = "md",
  className,
}: {
  name: string;
  url: string | null | undefined;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  // Per address: a new image is a new address, and gets its own chance to load.
  const [failed, setFailed] = useState<string>();
  const shown = url && failed !== url;
  return (
    <span
      aria-hidden
      className={cn(
        "inline-grid shrink-0 place-items-center overflow-hidden rounded-full bg-muted font-medium text-muted-foreground select-none",
        SIZES[size],
        className,
      )}
    >
      {shown ? (
        <img src={url} alt="" className="size-full object-cover" onError={() => setFailed(url)} />
      ) : (
        initialsOf(name)
      )}
    </span>
  );
}
