import { type ExtensionScreenComponent, sayIn } from "@repo/schemas";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { useSimulateExtension } from "#src/api/generated/api";
import { Consequence } from "#src/components/confirmation";
import { documentQuery, type Where } from "#src/components/extension-screens/document-field";
import { usePicked } from "#src/components/extension-screens/screen-picked";
import { PickerView } from "#src/components/extension-screens/screen-picker";
import { SimulateTable } from "#src/components/extension-screens/simulate-table";
import { usePersonRows } from "#src/components/extension-screens/use-person-rows";
import { FormError } from "#src/components/form";
import { Button } from "#src/components/ui/button";
import { Input } from "#src/components/ui/input";
import { Segmented } from "#src/components/ui/segmented";
import { Select } from "#src/components/ui/select";
import { ToggleChip } from "#src/components/ui/toggle-chip";
import { isInstalled, readAt } from "#src/lib/extension-screens";

type Source = NonNullable<Extract<ExtensionScreenComponent, { type: "simulate" }>["profiles"]>;
/** The names of the two pickers of `choose`: what is chosen is kept in the address, as a picker's. */
const PERSON = "simulate-person";
const GROUP = "simulate-group";

/** The elements of a list of a document, possibly another extension's (only if it shares it). */
function useChoices(where: Where, source: Source | undefined) {
  const from = { ...where, extension: source?.extension ?? where.extension };
  const shared =
    source?.extension === undefined ||
    source.extension === where.extension ||
    where.documents
      .find((one) => one.extension === source.extension)
      ?.declarations.some((one) => one.file === source.document && one.shared);
  const read = useQuery({
    ...documentQuery(from, source?.document ?? ""),
    enabled: source !== undefined && shared === true,
  });
  const found = source && shared ? readAt(read.data?.value, source.path) : undefined;
  return (Array.isArray(found) ? found : []).flatMap((element) => {
    const value = source ? readAt(element, source.key) : undefined;
    const label = source ? readAt(element, source.title) : undefined;
    return typeof value === "string" && typeof label === "string" ? [{ value, label }] : [];
  });
}

/**
 * What a role and some profiles could do on Dev, counted there by the code of the extension
 * (ADR 0090): numbers only. It says which rules were counted, and gives up when Dev takes too long.
 */
export function SimulateView({
  component,
  where,
}: {
  component: Extract<ExtensionScreenComponent, { type: "simulate" }>;
  where: Where;
}) {
  const { t, i18n } = useTranslation("screens");
  const roles = useChoices(where, component.roles);
  const profiles = useChoices(where, component.profiles);
  const [role, setRole] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [typedPerson, setPerson] = useState("");
  // The counts are for a user, or for a group where an extension brings groups (`choose`), or for
  // the person the screen's picker holds, else the one typed here.
  const choose = component.choose;
  const withGroups = choose?.group !== undefined && isInstalled(where, choose.group.when);
  const [by, setBy] = useState<"person" | "group">("person");
  const [chosenPerson] = usePicked(choose ? PERSON : undefined);
  const [chosenGroup] = usePicked(withGroups ? GROUP : undefined);
  const [pickedPerson] = usePicked(component.personFrom);
  const person = choose
    ? by === "person"
      ? chosenPerson
      : ""
    : component.personFrom
      ? pickedPerson
      : typedPerson;
  const group = withGroups && by === "group" ? chosenGroup : "";
  const simulate = useSimulateExtension();
  // With `roleFrom` / `profilesFrom`, the role and profiles are the person's own, read on Dev: for
  // a user chosen with the switch, never for a group (its role and profiles are picked), and the
  // profiles, with the switch, only where their extension is there to name them (a `personFrom` screen
  // keeps reading them, and says when it cannot).
  const ownMode = !choose || by === "person";
  const readsRole = component.roleFrom !== undefined && ownMode;
  const readsProfiles =
    component.profilesFrom !== undefined &&
    ownMode &&
    (component.personFrom !== undefined || profiles.length > 0);
  const ownRole = usePersonRows(where, readsRole ? component.roleFrom : undefined, person);
  const ownProfiles = usePersonRows(
    where,
    readsProfiles ? component.profilesFrom : undefined,
    person,
  );
  const ofPerson = readsRole || readsProfiles;
  const chosen = readsRole ? (ownRole.values[0] ?? "") : role || roles[0]?.value || "";
  const profilesNow = readsProfiles ? ownProfiles.values : picked;
  const result = simulate.data;
  // Likewise « Comes from »: only where the simulator says what gives each answer.
  const sourced = result?.rows.some((row) => row.from || row.refused?.length) ?? false;
  const nameOf = (id: string) =>
    id === "role"
      ? t("simulate.from.role")
      : (profiles.find((one) => one.value === id)?.label ?? id);
  // The column exists only when the extension's simulator measures a cost.
  const costed = result?.rows.some((row) => row.cost !== undefined) ?? false;
  return (
    <section
      aria-label={sayIn(i18n.language, component.title, where.messages)}
      className="grid items-start gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]"
    >
      <div className="flex flex-col gap-3 rounded-md border p-4">
        <h3 className="text-sm font-semibold">{t("simulate.who")}</h3>
        {choose && (
          <div className="flex flex-col gap-2">
            {withGroups && (
              <Segmented
                label={t("simulate.by.label")}
                size="sm"
                value={by}
                options={[
                  { value: "person", label: t("simulate.by.person") },
                  { value: "group", label: t("simulate.by.group") },
                ]}
                onChange={(next) => {
                  // The answer on screen is that of the other kind of choice: leave no stale result.
                  simulate.reset();
                  setBy(next);
                }}
              />
            )}
            {by === "group" && withGroups && choose.group ? (
              <PickerView
                key={GROUP}
                where={where}
                component={{
                  type: "picker",
                  name: GROUP,
                  label: choose.group.label,
                  rows: choose.group.rows,
                }}
              />
            ) : (
              <PickerView
                key={PERSON}
                where={where}
                component={{
                  type: "picker",
                  name: PERSON,
                  label: choose.person.label,
                  rows: choose.person.rows,
                }}
              />
            )}
          </div>
        )}
        {ofPerson && (
          <p className="text-sm text-muted-foreground">
            {person === ""
              ? t("simulate.pickPerson")
              : ownRole.failed || ownProfiles.failed
                ? t("simulate.readFailed")
                : ownRole.loading || ownProfiles.loading
                  ? t("simulate.reading")
                  : readsRole && chosen === ""
                    ? t("simulate.noRole")
                    : t("simulate.ofPerson")}
          </p>
        )}
        {!readsRole && (
          <label className="flex flex-col gap-1 text-sm text-muted-foreground">
            {t("simulate.role")}
            <Select value={chosen} onChange={(event) => setRole(event.target.value)}>
              {roles.map((one) => (
                <option key={one.value} value={one.value}>
                  {one.label}
                </option>
              ))}
            </Select>
          </label>
        )}
        {profiles.length > 0 && !readsProfiles && (
          <div className="flex flex-col gap-1 text-sm text-muted-foreground">
            {t("simulate.profiles")}
            <div
              role="group"
              aria-label={t("simulate.profiles")}
              className="flex flex-wrap gap-1.5"
            >
              {profiles.map((one) => (
                <ToggleChip
                  key={one.value}
                  pressed={picked.includes(one.value)}
                  onPressedChange={(on) =>
                    setPicked(on ? [...picked, one.value] : picked.filter((x) => x !== one.value))
                  }
                >
                  {one.label}
                </ToggleChip>
              ))}
            </div>
          </div>
        )}
        {component.person && !component.personFrom && (
          <label className="flex flex-col gap-1 text-sm text-muted-foreground">
            {t("simulate.person")}
            <Input value={person} onChange={(e) => setPerson(e.target.value)} />
          </label>
        )}
        <Button
          disabled={
            chosen === "" ||
            (ofPerson && person === "") ||
            ownRole.loading ||
            ownProfiles.loading ||
            ownRole.failed ||
            ownProfiles.failed ||
            simulate.isPending
          }
          onClick={() =>
            simulate.mutate({
              projectId: where.projectId,
              data: {
                branch: where.branch,
                extension: where.extension,
                role: chosen,
                profiles: profilesNow,
                ...(person.trim() === "" ? {} : { person: person.trim() }),
                ...(group === "" ? {} : { group }),
              },
            })
          }
        >
          {t("simulate.run")}
        </Button>
        <p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">
          <strong className="font-semibold text-foreground">{t("simulate.devData")}</strong>{" "}
          {t("simulate.readOnly")}
        </p>
      </div>
      <div className="flex min-w-0 flex-col gap-3">
        {simulate.isError && <FormError message={t("simulate.failed")} />}
        {!result && !simulate.isError && (
          <p className="rounded-md border p-4 text-sm text-muted-foreground">
            {t(
              !choose
                ? "simulate.empty"
                : withGroups
                  ? "simulate.emptyChoose"
                  : "simulate.emptyPerson",
            )}
          </p>
        )}
        {result && (
          <>
            {result.tooLong ? (
              <Consequence tone="warning">{t("simulate.tooLong")}</Consequence>
            ) : (
              <SimulateTable
                label={sayIn(i18n.language, component.title, where.messages)}
                rows={result.rows}
                sourced={sourced}
                costed={costed}
                nameOf={nameOf}
              />
            )}
            {costed && !result.tooLong && (
              <p className="text-xs text-muted-foreground">{t("simulate.cost.note")}</p>
            )}
            <Consequence tone={result.draftChanges > 0 ? "warning" : "note"}>
              {/* One string: a `false` child would draw an empty second bullet (#1903). */}
              {result.draftChanges > 0
                ? `${t("simulate.rules")} ${t("simulate.drafts", { count: result.draftChanges })}`
                : t("simulate.rules")}
            </Consequence>
          </>
        )}
      </div>
    </section>
  );
}
