import type { ComponentProps, ElementType, ReactNode } from "react";

/**
 * Text cut with an ellipsis (or clamped) whose whole value stays at hand: in the native `title`
 * and so in the accessible name, which is what the layout check of the e2e reads (a styled
 * `Tooltip` gives neither, and shows nothing on a touch screen). It is the only place a `title`
 * is allowed on an element; anything else that explains itself uses `Tooltip`. `title` is the
 * whole value; nothing is set when it is empty.
 */
export function CutText<T extends ElementType = "span">({
  as,
  title,
  className,
  ...props
}: { as?: T; title: string | undefined } & Omit<ComponentProps<T>, "title">) {
  const Tag: ElementType = as ?? "span";
  return (
    // oxlint-disable-next-line react/forbid-dom-props -- see the comment of the component
    <Tag title={title || undefined} className={className} {...props} />
  );
}

/**
 * A title cut at three lines, its whole value in the native `title`. Apart from `HeadCell` so that
 * a header holding a button can clamp only its text: the target of the button (`hit-area`) lives
 * outside its box and a clamp around it would clip it.
 */
export function ClampedTitle({ title, children }: { title: string; children: ReactNode }) {
  return (
    <CutText title={title} className="line-clamp-3 min-w-0 [overflow-wrap:anywhere]">
      {children}
    </CutText>
  );
}
