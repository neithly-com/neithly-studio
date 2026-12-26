import { type ReactNode, useId } from "react";
import { useTranslation } from "react-i18next";

import type { ExtensionItem } from "#src/api/generated/api.schemas";
import { targetsText } from "#src/components/extensions/extension-names";
import { MultiCombobox } from "#src/components/ui/multi-combobox";
import type { useApplicationsRead } from "#src/lib/applications-read";

/** Where an extension is: asked when it is added, and changed after. */

export type Applications = NonNullable<ReturnType<typeof useApplicationsRead>["data"]>;

export function Group({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h3 id={id} className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        {title}
      </h3>
      {children}
    </section>
  );
}

type ApplicationsProps = {
  extension: ExtensionItem;
  read: Applications;
  value: string[];
  onChange: (apps: string[]) => void;
  disabled: boolean;
};

/** The applications it goes to, those of a kind it is not made for greyed out with why. */
export function ApplicationsSelect({
  extension,
  read,
  value,
  onChange,
  disabled,
}: ApplicationsProps) {
  const { t } = useTranslation("extensions");
  if (read.applications.length === 0) {
    return <p className="text-sm text-muted-foreground">{t("add.noApps")}</p>;
  }
  return (
    <MultiCombobox
      aria-label={t("add.apps", { targets: targetsText(extension.targets) })}
      placeholder={t("add.pickApps")}
      disabled={disabled}
      options={read.applications.map((application) => {
        const kind = read.kinds[application.id];
        const fits = kind !== undefined && extension.targets.includes(kind);
        return {
          value: application.slug,
          label: application.name,
          description: `apps/${application.slug}`,
          disabled: !fits,
          ...(fits ? {} : { hint: t("add.otherKind", { kind: kind ?? "?" }) }),
        };
      })}
      value={value}
      onValueChange={onChange}
    />
  );
}

/** The same, under the title of a part, as the window that adds it writes them. */
export function ApplicationsField(props: ApplicationsProps) {
  const { t } = useTranslation("extensions");
  return (
    <Group title={t("add.apps", { targets: targetsText(props.extension.targets) })}>
      <ApplicationsSelect {...props} />
    </Group>
  );
}
