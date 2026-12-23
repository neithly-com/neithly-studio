import { PLACE_COLORS, PLACE_ICONS, type PlaceColor, type PlaceIcon } from "@repo/schemas";
import { Ban, Box } from "lucide-react";
import { type ReactNode, useId } from "react";
import { useTranslation } from "react-i18next";

import { CutText } from "#src/components/ui/cut-text";
import { useCanWrite } from "#src/lib/rights";
import { PLACE_COLOR, PLACE_ICON } from "#src/lib/ui/appearance";
import { cn } from "#src/lib/utils";

/**
 * The radio of an option, unseen over the whole of it: a click anywhere on it chooses, and what
 * has the focus is as large as what shows it.
 */
const radio = "absolute inset-0 cursor-pointer opacity-0";

/** An option of a picker: its radio, and what it looks like; the ring of the focus on it. */
const option =
  "hit-area relative grid size-7 cursor-pointer place-items-center rounded-md border has-checked:border-foreground has-checked:inset-ring-1 has-checked:inset-ring-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring pointer-coarse:size-11";

/** A group of radios: « Aucune », then `options`, each with its name said, never only drawn. */
export function Picker<Key extends string>({
  legend,
  name,
  value,
  options,
  onChange,
  twoRows = false,
}: {
  legend: string;
  /** The name of its radios. */
  name: string;
  value: Key | null;
  options: { key: Key; label: string; look: ReactNode }[];
  onChange: (value: Key | null) => void;
  /** Eleven options, « Aucune » among them: even rows where one does not hold them. */
  twoRows?: boolean;
}) {
  const { t } = useTranslation("projects");
  const none = {
    key: null,
    label: t("appearance.none"),
    look: <Ban aria-hidden className="size-4 text-muted-foreground" />,
  };
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-sm font-medium">{legend}</legend>
      {/* A fieldset makes a poor container of its own: the width is read from this block. */}
      <div className="@container">
        <div
          className={cn(
            "gap-1",
            // The widths of a row of 6, then of 11, larger on a touch screen. Under 6 (320 px),
            // rows of 4, 4 and 3: rows of 5 would leave one alone again.
            twoRows
              ? "grid grid-cols-[repeat(4,max-content)] pointer-coarse:@min-[17.75rem]:grid-cols-[repeat(6,max-content)] pointer-coarse:@min-[32.75rem]:flex pointer-fine:@min-[11.75rem]:grid-cols-[repeat(6,max-content)] pointer-fine:@min-[21.75rem]:flex"
              : "flex flex-wrap",
          )}
        >
          {[none, ...options].map(({ key, label, look }) => (
            <CutText as="label" key={key ?? ""} className={option} title={label}>
              <input
                type="radio"
                name={name}
                className={radio}
                checked={value === key}
                onChange={() => onChange(key)}
              />
              {look}
              <span className="sr-only">{label}</span>
            </CutText>
          ))}
        </div>
      </div>
    </fieldset>
  );
}

/**
 * The icon and the colour of a project or an environment: its look as it will show on a card or
 * in the navigation, beside two compact groups of radios, each with « Aucune » first. Their names
 * are said, never only drawn. A reader sees the look alone.
 */
export function AppearanceFields({
  icon,
  color,
  onChange,
  of,
  name,
  image,
}: {
  icon: PlaceIcon | null;
  color: PlaceColor | null;
  onChange: (value: { icon: PlaceIcon | null; color: PlaceColor | null }) => void;
  /** What they are of: in the names of the groups, « Couleur du projet ». */
  of: "project" | "environment";
  /** Its name, shown beside the look it is given. */
  name: string;
  /** The image that takes the place of the icon, when it has one. */
  image?: string | undefined;
}) {
  const { t } = useTranslation("projects");
  const canWrite = useCanWrite();
  const id = useId();
  const tone = color ? PLACE_COLOR[color].text : "text-foreground";
  const Chosen = icon ? PLACE_ICON[icon] : Box;
  return (
    <div className="grid gap-5 @lg/page:grid-cols-[auto_1fr]">
      <div
        aria-hidden
        className={cn(
          "flex h-fit items-center gap-3 rounded-lg border px-3 py-2.5 @lg/page:flex-col @lg/page:px-6 @lg/page:py-4",
          color ? PLACE_COLOR[color].tint : "bg-muted/40",
        )}
      >
        {image ? (
          <img src={image} alt="" className="size-6 rounded object-cover" />
        ) : (
          <Chosen className={cn("size-6", tone)} />
        )}
        <span className={cn("max-w-32 truncate text-sm font-medium", tone)}>{name}</span>
      </div>
      {canWrite && (
        <div className="flex min-w-0 flex-col gap-4">
          <Picker
            legend={t(`appearance.color.${of}`)}
            twoRows
            name={`${id}-color`}
            value={color}
            options={PLACE_COLORS.map((key) => ({
              key,
              label: t(`appearance.colors.${key}`),
              look: (
                <span
                  aria-hidden
                  className={cn("size-3.5 rounded-full", PLACE_COLOR[key].swatch)}
                />
              ),
            }))}
            onChange={(value) => onChange({ icon, color: value })}
          />
          <Picker
            legend={t(`appearance.icon.${of}`)}
            name={`${id}-icon`}
            value={icon}
            options={PLACE_ICONS.map((key) => {
              const Icon = PLACE_ICON[key];
              return {
                key,
                label: t(`appearance.icons.${key}`),
                look: <Icon aria-hidden className={cn("size-4", tone)} />,
              };
            })}
            onChange={(value) => onChange({ icon: value, color })}
          />
        </div>
      )}
    </div>
  );
}
