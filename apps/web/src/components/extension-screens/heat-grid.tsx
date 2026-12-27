import { type Where } from "#src/components/extension-screens/document-field";
import { ICONS } from "#src/components/extension-screens/document-field";
import { useFrameRoom } from "#src/components/extension-screens/frame-room";
import type { TableComponent, useTableData } from "#src/components/extension-screens/table-data";
import { Tooltip } from "#src/components/ui/tooltip";
import { cn } from "#src/lib/utils";

/** The tint of a step of a heat map: a surface and a border, read in light and dark. */
const HEAT = {
  neutral: "border-border bg-muted",
  // A heat map is a ramp, not a verdict: dark green, green, olive, brown (in dark, the values of the
  // approved mockup; in light, pale ones that stay apart). Red stays for what is refused.
  success: "border-transparent bg-green-200/70 dark:bg-[#14301f]",
  info: "border-transparent bg-green-400/70 dark:bg-[#2c4a24]",
  warning: "border-transparent bg-yellow-200 dark:bg-[#4a4a1e]",
  danger: "border-transparent bg-orange-400 dark:bg-[#5a3a14]",
} as const;

type Heat = NonNullable<TableComponent["heat"]>;

/**
 * One to four small dots in the corner of a block, as many as its step is above the first: the level
 * is read without the colour (#1724). The first step, "no right", has none. They are small and sit in
 * the corner, so the blocks stay whole tints (a grid of whole blocks was asked for, not of badges).
 */
function Level({ level }: { level: number }) {
  if (level <= 0) return null;
  return (
    <span aria-hidden data-level={level} className="absolute right-1 bottom-1 flex gap-0.5">
      {Array.from({ length: level }, (_, at) => (
        // eslint-disable-next-line react/no-array-index-key
        <span key={at} className="size-1 rounded-full bg-foreground/60" />
      ))}
    </span>
  );
}

/**
 * A table drawn as a heat map: a grid of blocks tinted by the strongest right of each cell, the
 * detail in its tooltip, its steps in a legend. It scrolls inside its frame (names kept in view),
 * never the page, and each column keeps a minimum width (#2073).
 */
export function HeatGrid({
  component,
  heat,
  where,
  data,
}: {
  component: TableComponent;
  heat: Heat;
  where: Where;
  data: ReturnType<typeof useTableData>;
}) {
  const { say, rows, columns, weightOf, detailOf, stepOf } = data;
  const { frame, style } = useFrameRoom(true);
  return (
    <>
      <div ref={frame} style={style} className="overflow-auto rounded-md border">
        <table
          style={{ minWidth: `${9 + columns.length * 5}rem` }}
          className="w-full table-fixed border-separate border-spacing-0 text-sm"
        >
          <thead>
            <tr className="text-center text-muted-foreground">
              <th className="sticky top-0 left-0 z-30 w-36 bg-background px-2 text-left font-normal">
                {component.rowTitle ? say(component.rowTitle) : null}
              </th>
              {columns.map((column) => (
                <th
                  key={`${column.where.extension}/${column.key}`}
                  // A heat map names its columns and nothing else; the columns another extension
                  // brings (the profiles) are tinted, the detail is in the cell.
                  className={cn(
                    "sticky top-0 z-20 bg-background px-1 py-2 font-normal",
                    column.where.extension !== where.extension && "text-status-waiting",
                  )}
                >
                  <Tooltip content={column.title}>
                    <span className="block truncate">{column.title}</span>
                  </Tooltip>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key}>
                <th
                  scope="row"
                  className="sticky left-0 z-10 bg-background px-2 text-left font-mono text-xs font-normal"
                >
                  <Tooltip content={row.title}>
                    <span className="block truncate">{row.title}</span>
                  </Tooltip>
                  {row.subtitle && (
                    <span className="block font-sans text-xs text-muted-foreground">
                      {row.subtitle}
                    </span>
                  )}
                </th>
                {columns.map((column) => {
                  // A role that goes beyond every right is a cell like the others, the strongest.
                  const step = column.bypass
                    ? heat.scale.at(-1)
                    : stepOf(weightOf(row.key, column));
                  const detail = column.bypass ? [column.bypass] : detailOf(row.key, column);
                  const said = step ? say(step.label) : "";
                  return (
                    <td key={`${column.where.extension}/${column.key}`} className="p-0.5">
                      <Tooltip
                        content={
                          <span className="block">
                            <span className="block font-medium">
                              {row.title} · {column.title}
                            </span>
                            <span className="block">
                              {detail.length > 0 ? detail.join(" · ") : said}
                            </span>
                          </span>
                        }
                      >
                        <span
                          role="img"
                          aria-label={`${row.title}, ${column.title}: ${said}`}
                          className={cn(
                            "relative block h-7 w-full rounded-sm border",
                            HEAT[step?.tone ?? "neutral"],
                          )}
                        >
                          <Level level={step ? heat.scale.indexOf(step) : 0} />
                        </span>
                      </Tooltip>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="flex flex-wrap gap-4 text-xs text-muted-foreground">
        {heat.scale.map((step, at) => {
          const Icon = step.icon ? ICONS[step.icon] : undefined;
          return (
            // eslint-disable-next-line react/no-array-index-key
            <li key={at} className="flex items-center gap-1.5">
              <span
                className={cn(
                  "relative flex items-center justify-center rounded-sm border",
                  Icon ? "h-5 w-7 text-foreground" : "h-4 w-8",
                  HEAT[step.tone],
                )}
              >
                {Icon && <Icon aria-hidden className="size-3" />}
                <Level level={at} />
              </span>
              {say(step.label)}
            </li>
          );
        })}
      </ul>
    </>
  );
}
