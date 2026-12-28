import { Children, type ComponentProps, type ReactNode, useContext } from "react";

import { TableFrameContext } from "#src/components/table/table-context";
import { ClampedTitle, CutText } from "#src/components/ui/cut-text";
import { cn } from "#src/lib/utils";

/** A name of the code breaks after a dot, a dash or an underscore, not in the middle of a word. */
export function breakable(text: string): ReactNode[] {
  return text.split(/(?<=[._-])/).flatMap((part, at) =>
    // oxlint-disable-next-line react/no-array-index-key -- the parts of one string never reorder
    at === 0 ? [part] : [<wbr key={at} />, part],
  );
}

/**
 * The ground of a frozen cell of a row: the colour its row takes (`--row-bg`, set by `ROW_STATES`),
 * else the ground of the table (`--table-bg`), else that of the page. Opaque, so the cells slide under it.
 */
const FROZEN_GROUND = "bg-(--row-bg,var(--table-bg,var(--background)))";

/**
 * What a row that answers the pointer or a choice adds to its `<tr>`: the hover colour, and the
 * chosen one when it sets `data-state="selected"`. It sets `--row-bg`, which every cell of the row
 * paints, the frozen ones too, so the row is whole. A row without it keeps the ground of its table.
 */
export const ROW_STATES =
  "hover:[--row-bg:var(--row-hover)] data-[state=selected]:[--row-bg:var(--selected)]";

/**
 * A title of a column. `frozen` is the corner over the names of the rows: it stays in view when the
 * table scrolls sideways. The other titles stay in view going down only in a tall frame
 * (`TableFrame`). A long `title` wraps over three lines and is whole in its tooltip.
 */
export function HeadCell({
  frozen = false,
  width,
  title,
  className,
  style,
  children,
  ...props
}: ComponentProps<"th"> & {
  frozen?: boolean;
  /** A minimum and a width, for a column that must not be crushed (a CSS length or pixels). */
  width?: number | string;
  /** The whole title, said when it is cut at three lines. */
  title?: string;
}) {
  const { tall } = useContext(TableFrameContext);
  return (
    <th
      scope="col"
      style={width === undefined ? style : { width, minWidth: width, ...style }}
      className={cn(
        "border-b bg-(--table-bg,var(--background)) px-3 py-2 text-left align-bottom font-normal text-muted-foreground",
        // Positioned in any case: what is hidden inside (the words of a reader) stays in its cell.
        tall ? "sticky top-0 z-20" : "relative",
        frozen && ["sticky left-0 w-(--first) min-w-(--first) border-r", tall ? "z-30" : "z-10"],
        className,
      )}
      {...props}
    >
      {title === undefined ? children : <ClampedTitle title={title}>{children}</ClampedTitle>}
    </th>
  );
}

/**
 * The name of a row, frozen at the left: it stays in view when the table scrolls sideways, on an
 * opaque ground so the cells slide under it. It wraps over lines, after a dot or a dash first.
 */
export function RowHead({ className, children, ...props }: ComponentProps<"th">) {
  return (
    <th
      scope="row"
      className={cn(
        "sticky left-0 z-10 w-(--first) min-w-(--first) border-r border-b px-3 py-2 text-left font-normal [overflow-wrap:anywhere]",
        FROZEN_GROUND,
        className,
      )}
      {...props}
    >
      {Children.map(children, (child) => (typeof child === "string" ? breakable(child) : child))}
    </th>
  );
}

/**
 * A cell. `cut` is the whole value of a text that is cut with an ellipsis instead of wrapping, at
 * 16 rem unless the cell sets `--cut` (a column of a given width cuts at it, or the cell would
 * widen its column past the width it was given). It is positioned, so what is hidden inside it (the
 * words of a reader, absolute) stays in it and never widens the page. It paints the colour of its row
 * (`ROW_STATES`); a cell that a caller makes `sticky` is a frozen one and has the ground of one.
 */
export function Cell({
  cut,
  className,
  children,
  ...props
}: ComponentProps<"td"> & { cut?: string | undefined }) {
  return (
    <td
      className={cn(
        "relative border-b bg-(--row-bg,transparent) px-3 py-2 [&.sticky]:bg-(--row-bg,var(--table-bg,var(--background)))",
        className,
      )}
      {...props}
    >
      {cut === undefined ? (
        children
      ) : (
        <CutText title={cut} className="block max-w-[var(--cut,16rem)] truncate">
          {children}
        </CutText>
      )}
    </td>
  );
}
