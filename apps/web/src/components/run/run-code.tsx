import { type IndexedWorkflow, type OutlineNode, readFile, walkOutline } from "@repo/element-index";
import { type ReactNode, useMemo } from "react";
import { Trans, useTranslation } from "react-i18next";

import {
  useGetRepository,
  useReadElementIndex,
  useReadRepositoryFile,
  useReadVersionSource,
} from "#src/api/generated/api";
import type { AdminRun, Project } from "#src/api/generated/api.schemas";
import { KnownNodes, useNodesOf } from "#src/components/extension-nodes/known-nodes";
import { LoadError, Loading } from "#src/components/load-state";
import { Organigram } from "#src/components/organigram/organigram";
import { nodeId } from "#src/components/organigram/outline-words";
import { Pile } from "#src/components/organigram/pile";
import { runMarks } from "#src/components/run/run-marks";
import { InlineCode } from "#src/components/ui/inline-code";
import { statusOf } from "#src/lib/api-error";

type Environment = Project["environments"][number];

/** The views of a run beside its timeline (#559). */
export type RunView = "timeline" | "organigram" | "pile";

/** The frame of the views, as the timeline has one: a card with its heading. */
function Frame({ heading, children }: { heading: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby="run-code" className="min-w-0 rounded-lg border bg-card">
      <div className="border-b px-3 py-2">
        <h2 id="run-code" className="text-sm font-semibold">
          {heading}
        </h2>
      </div>
      <div className="p-3">{children}</div>
    </section>
  );
}

/**
 * A run laid on its workflow (#559, design section 7, phase 3 stage 4): the code of the run's own
 * version, read where `RestoreVersion` reads it (the branch the environment follows, or the newest
 * commit of its history that has it, ADR 0022), drawn as its flowchart or its stack, each step
 * marked with the status its journal gives it. A click on a step the run went through chooses it,
 * as a row of the timeline does. The code is that of the branch, which an environment that
 * deploys may run a commit behind: the heading says where it was read.
 */
export function RunCode({
  project,
  environment,
  run,
  view,
  selected,
  onSelect,
}: {
  project: Project;
  environment: Environment;
  run: AdminRun;
  view: Exclude<RunView, "timeline">;
  /** The key of the step chosen, as the journal has it. */
  selected: string | undefined;
  onSelect: (key: string) => void;
}) {
  const { t } = useTranslation("run");
  const repository = useGetRepository(project.id, { query: { retry: false, staleTime: 60_000 } });
  const workspace = repository.data?.workspace;
  const branch = workspace ? (environment.branch ?? workspace.defaultBranch) : undefined;
  const source = useReadVersionSource(
    project.id,
    { branch: branch ?? "", slug: run.workflow, version: run.version },
    { query: { enabled: branch !== undefined, retry: false, staleTime: 60_000 } },
  );
  // In the branch, its text is read there; from an older commit, it comes with the answer.
  const inHead = source.data?.inHead === true;
  const file = useReadRepositoryFile(
    project.id,
    { branch: branch ?? "", path: source.data?.path ?? "" },
    { query: { enabled: branch !== undefined && inHead, retry: false, staleTime: 60_000 } },
  );
  const text = inHead
    ? file.data?.encoding === "utf-8" && file.data.content !== null
      ? file.data.content
      : undefined
    : (source.data?.content ?? undefined);
  const path = source.data?.path;
  const workflow = useMemo(
    () =>
      path === undefined || text === undefined
        ? undefined
        : readFile(path, text).elements.find(
            (element): element is IndexedWorkflow =>
              element.kind === "workflow" &&
              element.slug === run.workflow &&
              element.version === run.version,
          ),
    [path, text, run.workflow, run.version],
  );
  const marks = useMemo(
    () => (workflow ? runMarks(workflow.outline, run.steps) : undefined),
    [workflow, run.steps],
  );

  // What a step that runs a node of an extension is called: only the index of the branch says it.
  const runsNodes = useMemo(() => {
    let found = false;
    walkOutline(workflow?.outline ?? [], (node) => {
      if (node.kind === "step" && node.node) found = true;
    });
    return found;
  }, [workflow]);
  const index = useReadElementIndex(
    project.id,
    { branch: branch ?? "" },
    { query: { enabled: runsNodes && branch !== undefined, retry: false, staleTime: 60_000 } },
  );
  const nodes = useNodesOf(index.data?.elements, path);

  const values = { version: run.version, branch: branch ?? "" };
  const code = {
    code: <InlineCode />,
    aside: <span className="font-normal text-muted-foreground" />,
  };
  const plain = t("code.title", values);

  if (repository.data && !workspace) {
    return (
      <Frame heading={plain}>
        <p className="text-sm text-muted-foreground">{t("code.noRepository")}</p>
      </Frame>
    );
  }
  if (source.isError && statusOf(source.error) === 404) {
    return (
      <Frame heading={plain}>
        <p className="text-sm text-muted-foreground">
          <Trans t={t} i18nKey="code.notFound" values={values} components={code} />
        </p>
      </Frame>
    );
  }
  const failed = repository.isError ? repository : source.isError ? source : file.isError && file;
  if (failed) {
    return (
      <Frame heading={plain}>
        <LoadError onRetry={() => failed.refetch()}>{t("code.unread")}</LoadError>
      </Frame>
    );
  }
  if (!source.data || (inHead && !file.data)) {
    return (
      <Frame heading={plain}>
        <Loading>{t("code.loading")}</Loading>
      </Frame>
    );
  }
  const heading = inHead ? (
    <Trans t={t} i18nKey="code.inBranch" values={values} components={code} />
  ) : (
    <Trans
      t={t}
      i18nKey="code.inCommit"
      values={{ ...values, commit: source.data.commit.slice(0, 7) }}
      components={code}
    />
  );
  if (!workflow || !text || !marks) {
    return (
      <Frame heading={heading}>
        <p className="text-sm text-muted-foreground">{t("code.unknown", values)}</p>
      </Frame>
    );
  }
  const chosen = [...marks].find(([, mark]) => mark.key === selected)?.[0];
  const choose = (node: OutlineNode) => {
    const mark = marks.get(nodeId(node));
    if (mark) onSelect(mark.key);
  };
  return (
    <Frame heading={heading}>
      <p className="mb-2 text-sm text-muted-foreground">{t("code.hint")}</p>
      <KnownNodes nodes={nodes}>
        {view === "organigram" ? (
          // As tall as a chart reads well in a page; it scrolls inside, as in the editor.
          <div className="h-[32rem] overflow-hidden rounded-lg border">
            <Organigram
              workflow={workflow}
              text={text}
              selected={chosen}
              onSelect={choose}
              marks={marks}
            />
          </div>
        ) : (
          <Pile
            workflow={workflow}
            text={text}
            label={t("code.stackOf", { workflow: run.workflow, version: run.version })}
            inPage
            selected={chosen}
            onSelect={choose}
            marks={marks}
          />
        )}
      </KnownNodes>
    </Frame>
  );
}
