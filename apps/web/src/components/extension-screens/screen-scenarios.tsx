import { Check, Plus, RotateCw, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { useListEnvironmentRows, useListProjects } from "#src/api/generated/api";
import type { SimulatedExtension } from "#src/api/generated/api.schemas";
import { type Where, useExtensionDocument } from "#src/components/extension-screens/document-field";
import { FormError } from "#src/components/form";
import { Button } from "#src/components/ui/button";
import { Input } from "#src/components/ui/input";
import { Select } from "#src/components/ui/select";
import { WritersOnly } from "#src/components/writers-only";
import { readAt, writeAt } from "#src/lib/extension-screens";
import { logFailure } from "#src/lib/log-failure";
import { retryUnlessEnvironment } from "#src/lib/runs/runs";

export type Answer = "yes" | "no" | "depends";
export const ACTIONS = ["read", "create", "update", "delete"] as const;
type Action = (typeof ACTIONS)[number];
type Who = { role: string; profiles: string[]; person?: string };

/** One kept scenario: who is simulated, and what a table must answer. Only the id of a person. */
interface Scenario extends Who {
  id: string;
  name: string;
  expect: { table: string } & Partial<Record<Action, Answer>>;
}

function isScenario(value: unknown): value is Scenario {
  if (typeof value !== "object" || value === null) return false;
  const one = value as Record<string, unknown>;
  const expect = one.expect as Record<string, unknown> | undefined;
  return (
    typeof one.id === "string" &&
    typeof one.name === "string" &&
    typeof one.role === "string" &&
    Array.isArray(one.profiles) &&
    typeof expect === "object" &&
    expect !== null &&
    typeof expect.table === "string"
  );
}

/** What differs between a scenario and a result: the actions whose answer is not the one kept. */
export function differences(scenario: Scenario, result: SimulatedExtension) {
  const row = result.rows.find((one) => one.table === scenario.expect.table);
  return ACTIONS.flatMap((action) => {
    const expected = scenario.expect[action];
    if (expected === undefined) return [];
    const got = row?.actions[action];
    return got === expected ? [] : [{ action, expected, got }];
  });
}

type Verdicts = Record<string, "pass" | "fail" | "error">;

/**
 * The scenarios of a simulation (#1631): answers kept in a document of the extension, replayed on Dev
 * on demand and compared with what the rules give now. Written as a draft like any document.
 */
export function ScenariosView({
  where,
  source,
  lookup,
  who,
  result,
  run,
}: {
  where: Where;
  source: { document: string; path: string };
  /** Where the person of a scenario is looked up, when the screen has a picker for them. */
  lookup?: { table: string; value: string } | undefined;
  who: Who;
  result: SimulatedExtension | undefined;
  run: (who: Who) => Promise<SimulatedExtension>;
}) {
  const { t } = useTranslation("screens");
  const { document, replace, failed } = useExtensionDocument(where, source.document);
  const found = readAt(document.data?.value, source.path);
  // Written back as found: an entry this form does not know (edited by hand, newer) is kept.
  const raw: unknown[] = Array.isArray(found) ? found : [];
  const scenarios = raw.filter(isScenario);
  const loaded = document.data !== undefined;
  const [name, setName] = useState("");
  const [table, setTable] = useState("");
  const [verdicts, setVerdicts] = useState<Verdicts>({});
  const [lines, setLines] = useState<Record<string, string[]>>({});
  const [replaying, setReplaying] = useState(false);
  const tables = result && !result.tooLong ? result.rows.map((row) => row.table) : [];
  // A table of an older result may be gone from the new one.
  const chosen = tables.includes(table) ? table : (tables[0] ?? "");

  async function add() {
    const row = result?.rows.find((one) => one.table === chosen);
    if (!loaded || !row || name.trim() === "") return;
    const scenario: Scenario = {
      id: `s${crypto.randomUUID().slice(0, 8)}`,
      name: name.trim(),
      ...who,
      expect: { table: row.table, ...row.actions },
    };
    // Written at the end: the order of a list is the order it was made in.
    await replace(writeAt(document.data?.value ?? {}, source.path, [...raw, scenario]));
    setName("");
  }

  async function replay() {
    setReplaying(true);
    const next: Verdicts = {};
    const said: Record<string, string[]> = {};
    for (const scenario of scenarios) {
      try {
        const answer = await run(scenario);
        const wrong = differences(scenario, answer);
        next[scenario.id] = wrong.length === 0 ? "pass" : "fail";
        said[scenario.id] = wrong.map((one) =>
          t("scenarios.mismatch", {
            action: t(`simulate.actions.${one.action}`),
            table: scenario.expect.table,
            expected: t(`simulate.verdict.${one.expected}`),
            got: one.got === undefined ? "–" : t(`simulate.verdict.${one.got}`),
          }),
        );
      } catch (error) {
        logFailure(`The scenario ${scenario.id} could not be replayed`, error);
        next[scenario.id] = "error";
      }
    }
    setVerdicts(next);
    setLines(said);
    setReplaying(false);
  }

  return (
    <section aria-label={t("scenarios.title")} className="flex flex-col gap-3 border-t p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold">{t("scenarios.title")}</h3>
        {scenarios.length > 0 && (
          <Button variant="outline" disabled={replaying} onClick={() => void replay()}>
            <RotateCw aria-hidden className="size-3.5" />
            {t("scenarios.replay")}
          </Button>
        )}
      </div>
      {scenarios.length === 0 && (
        <p className="text-sm text-muted-foreground">{t("scenarios.none")}</p>
      )}
      <ul className="flex flex-col gap-1.5 text-sm">
        {scenarios.map((scenario) => (
          <li key={scenario.id} className="flex items-center gap-2">
            <Mark
              verdict={verdicts[scenario.id]}
              label={t(`scenarios.state.${verdicts[scenario.id] ?? "unknown"}`)}
            />
            <span>
              {scenario.name}
              {scenario.person !== undefined && (
                <span className="text-muted-foreground">
                  {" "}
                  · {t("scenarios.person", { id: scenario.person })}
                </span>
              )}
              {scenario.person !== undefined && lookup && (
                <PersonGone where={where} lookup={lookup} person={scenario.person} />
              )}
              {(lines[scenario.id] ?? []).map((line) => (
                <span key={line} className="block text-status-failed">
                  {line}
                </span>
              ))}
              {verdicts[scenario.id] === "error" && (
                <span className="block text-status-failed">{t("scenarios.error")}</span>
              )}
            </span>
          </li>
        ))}
      </ul>
      <WritersOnly>
        {result && !result.tooLong && (
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex min-w-48 flex-1 flex-col gap-1 text-xs text-muted-foreground">
              {t("scenarios.name")}
              <Input value={name} onChange={(event) => setName(event.target.value)} />
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              {t("scenarios.table")}
              <Select value={chosen} onChange={(event) => setTable(event.target.value)}>
                {tables.map((one) => (
                  <option key={one} value={one}>
                    {one}
                  </option>
                ))}
              </Select>
            </label>
            <Button disabled={!loaded || name.trim() === ""} onClick={() => void add()}>
              <Plus aria-hidden className="size-3.5" />
              {t("scenarios.add")}
            </Button>
          </div>
        )}
        {failed && <FormError message={t("scenarios.saveFailed")} />}
      </WritersOnly>
    </section>
  );
}

/**
 * Says so when the person a scenario kept no longer exists on Dev: the scenario holds only their id,
 * so replaying it would give answers that differ for that reason alone, with nothing to tell why.
 * A lookup that fails says nothing: a person is not gone because Dev could not be asked.
 */
function PersonGone({
  where,
  lookup,
  person,
}: {
  where: Where;
  lookup: { table: string; value: string };
  person: string;
}) {
  const { t } = useTranslation("screens");
  const projects = useListProjects();
  const project = projects.data?.projects.find(
    (one) => one.id === where.projectId || one.slug === where.projectId,
  );
  // Dev is where a simulation runs and the only environment whose rows an extension screen reads.
  const dev = project?.environments.find((environment) => environment.slug === "dev")?.id;
  const found = useListEnvironmentRows(
    project?.id ?? where.projectId,
    dev ?? "",
    lookup.table,
    {
      limit: 1,
      columns: lookup.value,
      filter: JSON.stringify([{ column: lookup.value, op: "eq", value: person }]),
    },
    { query: { enabled: dev !== undefined, retry: retryUnlessEnvironment } },
  );
  if (!found.data || found.data.rows.length > 0) return null;
  return <span className="block text-status-waiting">{t("scenarios.personGone")}</span>;
}

function Mark({ verdict, label }: { verdict: Verdicts[string] | undefined; label: string }) {
  const base = "grid size-5 shrink-0 place-items-center rounded border";
  if (verdict === "pass")
    return (
      <span
        role="img"
        aria-label={label}
        className={`${base} border-status-passed text-status-passed`}
      >
        <Check aria-hidden className="size-3.5" />
      </span>
    );
  if (verdict === undefined)
    return <span role="img" aria-label={label} className={`${base} border-dashed`} />;
  return (
    <span
      role="img"
      aria-label={label}
      className={`${base} border-status-failed text-status-failed`}
    >
      <X aria-hidden className="size-3.5" />
    </span>
  );
}
