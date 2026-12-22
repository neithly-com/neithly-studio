import { useTranslation } from "react-i18next";

import { FieldLabel } from "#src/components/ui/field";

/**
 * The label of a field the viewer must fill, and the tag that says so at its right. The tag is for
 * the eye, and stays out of the name of the field: its control says `required`.
 */
export function RequiredLabel(props: React.ComponentProps<typeof FieldLabel>) {
  const { t } = useTranslation("common");
  return (
    <span className="flex items-center gap-2">
      <FieldLabel {...props} />
      <span
        aria-hidden
        className="rounded border px-1.5 text-[11px] leading-4 font-normal text-muted-foreground"
      >
        {t("fields.required")}
      </span>
    </span>
  );
}
