import { useTranslation } from "react-i18next";

import { FieldLabel } from "#src/components/ui/field";
import { Tag } from "#src/components/ui/tag";

/**
 * The label of a field the viewer must fill, and the tag that says so at its right. The tag is for
 * the eye, and stays out of the name of the field: its control says `required`.
 */
export function RequiredLabel(props: React.ComponentProps<typeof FieldLabel>) {
  return (
    <span className="flex items-center gap-2">
      <FieldLabel {...props} />
      <RequiredTag />
    </span>
  );
}

/** The tag alone, for a field whose name is not a `<label>` (a group of cards, a list of choices). */
export function RequiredTag() {
  const { t } = useTranslation("common");
  return <Tag aria-hidden>{t("fields.required")}</Tag>;
}
