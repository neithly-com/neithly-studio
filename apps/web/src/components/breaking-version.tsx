import { keepVersion } from "@repo/element-index";
import { useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";

import { readRepositoryFile, useListDrafts } from "#src/api/generated/api";
import type { ElementIndex, Project } from "#src/api/generated/api.schemas";
import { saveCreation, settledFile } from "#src/components/new-element";
import { repositoryRefusal } from "#src/components/repository-settings";
import { useEnvironmentReadings } from "#src/components/runs-left";
import { Button } from "#src/components/ui/button";
import { listOf } from "#src/lib/format";
import { retiringOf, runsLeftOf } from "#src/lib/runs/retiring";
import { announce } from "#src/lib/ui/announce";
import { saidText } from "#src/lib/ui/said";
import { cn } from "#src/lib/utils";

type Element = ElementIndex["elements"][number];
type Problem = ElementIndex["problems"][number];

const fileOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);

/**
 * « Créer la version N » (ADR 0022): the code its runs need, at the commit the problem names, kept
 * beside the workflow, its class renamed and listed in the module, and the workflow one version
 * up, as drafts the user commits from Changements.
 */
function useKeepVersion({
  projectId,
  branch,
  problem,
  since,
  workflow,
}: {
  projectId: string;
  branch: string;
  problem: Problem;
  /** The commit where the version started. */
  since: string;
  workflow: Element | undefined;
}) {
  const { t } = useTranslation("editor");
  const queryClient = useQueryClient();
  const drafts = useListDrafts(projectId, { branch });
  const [sending, setSending] = useState(false);
  const [said, setSaid] = useState<{ text: string; failed: boolean }>();
  const version = workflow?.kind === "workflow" ? workflow.version + 1 : undefined;
  const modulePath = workflow?.kind === "workflow" ? workflow.modules?.[0] : undefined;

  const keep = async () => {
    if (!drafts.data) return;
    setSaid(undefined);
    if (modulePath === undefined) {
      setSaid({
        text: t("elements.noModule", { file: fileOf(problem.path) }),
        failed: true,
      });
      return;
    }
    setSending(true);
    try {
      const path = problem.path;
      // After what the panes of these files save is saved: a save landing after would write over.
      const [started, workflowSettled, moduleSettled] = await Promise.all([
        readRepositoryFile(projectId, { branch, path, commit: since }),
        settledFile(projectId, branch, path),
        settledFile(projectId, branch, modulePath),
      ]);
      for (const settled of [workflowSettled, moduleSettled]) {
        if ("failure" in settled) {
          setSaid({ text: settled.failure, failed: true });
          return;
        }
      }
      const workflowNow = "shown" in workflowSettled ? workflowSettled.shown : null;
      const moduleNow = "shown" in moduleSettled ? moduleSettled.shown : null;
      if (!workflowNow || !moduleNow || started.content === null) {
        setSaid({
          text: t("elements.cannotRead", { file: !moduleNow ? modulePath : path }),
          failed: true,
        });
        return;
      }
      const kept = keepVersion({
        path,
        before: started.content,
        after: workflowNow.text,
        module: { path: modulePath, text: moduleNow.text },
      });
      if (kept === undefined) {
        setSaid({ text: t("elements.nothingToKeep"), failed: false });
        return;
      }
      if ("refused" in kept) {
        setSaid({ text: kept.refused, failed: true });
        return;
      }
      await saveCreation({
        projectId,
        branch,
        drafts: drafts.data,
        files: kept.files,
        read: new Map([
          [path, workflowNow],
          [modulePath, moduleNow],
        ]),
        queryClient,
      });
      const text = t("elements.versionKept", {
        version: kept.version,
        file: fileOf(kept.keptPath),
      });
      setSaid({ text, failed: false });
      announce(text);
    } catch (error) {
      setSaid({
        text: t("elements.notCreated", { reason: repositoryRefusal(error) }),
        failed: true,
      });
    } finally {
      setSending(false);
    }
  };
  return { keep, sending, said, version, ready: drafts.data !== undefined };
}

/**
 * What the problem of a durable workflow whose code breaks its runs under way, without a new
 * version (ADR 0022), says in plain words: what is at risk and for how many runs, what to do, and
 * what mends it. The commit comes last. Where it is shown is the caller's.
 */
export function useBreaking({
  projectId,
  branch,
  environments,
  problem,
  workflow,
  readOnly,
}: {
  projectId: string;
  branch: string;
  environments: Project["environments"];
  problem: Problem;
  workflow: Element | undefined;
  /** Nothing can be written: the way to mend it is not offered. */
  readOnly: boolean;
}) {
  const { t } = useTranslation(["editor", "common"]);
  const { since, values } = problem;
  // The server always gives both; a missing one reads as the first version rather than « NaN ».
  const kept = Number(values?.kept ?? 1);
  const version = Number(values?.version ?? kept + 1);
  const slug = workflow?.kind === "workflow" ? workflow.slug : undefined;
  const name = String(values?.name ?? slug ?? "");
  const readings = useEnvironmentReadings(projectId, environments, slug !== undefined);
  const retiring = slug === undefined ? undefined : retiringOf(slug, kept, readings);
  const left = slug === undefined ? [] : runsLeftOf(slug, kept, readings);
  // « None » is said only once every environment where the version runs has answered.
  const state =
    retiring?.kind === "draining" ? "Runs" : retiring?.kind === "retirable" ? "None" : "Unknown";
  const reasons = (problem.reasons ?? []).map(saidText).join(", ");
  const runs = listOf(
    left.map(({ name: environment, unfinished }) =>
      t("editor:breaking.runsOf", { count: unfinished, name: environment }),
    ),
  );
  const mend = useKeepVersion({ projectId, branch, problem, since: since ?? "", workflow });
  return {
    title: t(`editor:breaking.title${state}`, { name, kept }),
    body: t(`editor:breaking.body${state}`, { kept, version, reasons, runs }),
    hint: t("editor:breaking.hint", { version }),
    detail: t("editor:breaking.detail", { commit: since?.slice(0, 7) ?? "", kept }),
    canMend: since !== undefined && !readOnly,
    mend,
  };
}

type Breaking = ReturnType<typeof useBreaking>;

/** The title and the body of the problem. */
export function BreakingText({ breaking }: { breaking: Breaking }) {
  return (
    <>
      <span className="font-medium">{breaking.title}</span>
      <span>{breaking.body}</span>
    </>
  );
}

/** What comes under the text: what the button does, the button, how it went, the detail. */
export function BreakingActions({
  breaking,
  link,
}: {
  breaking: Breaking;
  /** The file and line, linked to its place, for the detail line. */
  link?: ReactNode;
}) {
  const { t } = useTranslation(["editor", "common"]);
  const { mend } = breaking;
  return (
    <>
      {breaking.canMend && (
        <>
          <span className="text-xs text-muted-foreground">{breaking.hint}</span>
          <span className="my-1">
            <Button
              size="xs"
              disabled={mend.sending || !mend.ready || mend.version === undefined}
              onClick={() => void mend.keep()}
            >
              {mend.sending
                ? t("common:creating")
                : mend.version === undefined
                  ? t("editor:elements.createAVersion")
                  : t("editor:elements.createVersion", { version: mend.version })}
            </Button>
          </span>
        </>
      )}
      {mend.said !== undefined && (
        <span
          role={mend.said.failed ? "alert" : "status"}
          className={cn("text-xs", mend.said.failed && "text-destructive")}
        >
          {mend.said.text}
        </span>
      )}
      <span className="text-xs text-muted-foreground">
        {breaking.detail} {link}
      </span>
    </>
  );
}
