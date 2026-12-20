import { Dialog } from "@base-ui/react/dialog";
import { useQueryClient } from "@tanstack/react-query";
import { GitMerge } from "lucide-react";
import { type ReactNode, type RefObject, useId, useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";

import {
  getGetRepositoryQueryKey,
  getListJobsQueryKey,
  mergeBranches,
  useCompareBranches,
} from "#src/api/generated/api";
import type { BranchComparison, Project } from "#src/api/generated/api.schemas";
import { ResolveBranchConflicts } from "#src/components/branch-conflicts";
import { LoadError } from "#src/components/load-state";
import { repositoryRefusal } from "#src/components/repository-settings";
import { TypeAllHint } from "#src/components/type-all-hint";
import { Button } from "#src/components/ui/button";
import { DialogShell } from "#src/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "#src/components/ui/field";
import { Input } from "#src/components/ui/input";
import { Select } from "#src/components/ui/select";
import { i18n } from "#src/i18n/i18n";
import { wordsOf } from "#src/i18n/words";
import { readApplicationsAgain } from "#src/lib/applications-read";
import { setPreferences, usePreference } from "#src/lib/preferences";

/** What merging does, by the state of the two branches (the words of the requests of ADR 0029). */
const EFFECT = wordsOf<BranchComparison["state"]>(
  ["fast_forward", "merge", "absent", "conflicts", "up_to_date", "unrelated"],
  (state) => i18n.t(`requests:effect.${state}`),
);

const MERGEABLE = new Set<BranchComparison["state"]>(["fast_forward", "merge", "absent"]);

const problemOf = (error: unknown) =>
  (error as { info?: { problem?: string } } | null)?.info?.problem;

/** The protected environment whose branch is merged into, if it is one's. */
const protectedTarget = (project: Project, target: string) =>
  project.environments.find((candidate) => candidate.protected && candidate.branch === target);

/** Why a merge was refused, in the words of the page. */
function refusal(error: unknown) {
  switch (problemOf(error)) {
    case "branch_moved":
      return i18n.t("requests:refused.branchMoved");
    case "remote_moved":
      return i18n.t("requests:refused.remoteMoved");
    case "remote_refused":
      return i18n.t("requests:refused.remoteRefused");
    case "merge_conflict":
      return i18n.t("requests:refused.conflict");
    default:
      return repositoryRefusal(error);
  }
}

function typeHint(name: string) {
  const capitals = name.match(/\p{Lu}/gu)?.length ?? 0;
  return capitals === 0
    ? i18n.t("requests:merge.type", { name })
    : i18n.t("requests:merge.typeCapitals", { name, count: capitals });
}

/**
 * « Merge into… » (ADR 0048): the branch worked on, merged into another through git, with or
 * without a remote. The target is chosen among the branches; what the merge does is said, on the
 * heads the page read; the name of the environment is typed when the target is the branch of a
 * protected one. Files in conflict are listed: they are settled on the source first.
 */
export function BranchMergeDialog({
  project,
  source,
  branches,
  open,
  onOpenChange,
  finalFocus,
}: {
  project: Project;
  source: string;
  /** The branches of the repository. */
  branches: string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  finalFocus?: RefObject<HTMLElement | null>;
}) {
  const { t } = useTranslation(["requests", "editor"]);
  const id = useId();
  const queryClient = useQueryClient();
  const field = useRef<HTMLInputElement>(null);
  const settledFocus = useRef<HTMLButtonElement>(null);
  const savedAuthor = usePreference((preferences) => preferences.author);
  const targets = branches.filter((name) => name !== source);
  const [chosen, setChosen] = useState<string>();
  const target = chosen ?? targets[0];
  const [typed, setTyped] = useState("");
  const [author, setAuthor] = useState(savedAuthor);
  const [failure, setFailure] = useState<string>();
  const [busy, setBusy] = useState(false);
  const comparison = useCompareBranches(
    project.id,
    { source, target: target ?? "" },
    { query: { enabled: open && target !== undefined } },
  );
  const compared = comparison.data;
  const environment = target === undefined ? undefined : protectedTarget(project, target);
  const exact = environment === undefined || typed === environment.name;
  const mergeable = compared !== undefined && MERGEABLE.has(compared.state);
  const waits = compared?.unwritten === "writing";
  const authorMissing = savedAuthor.name.trim() === "" || savedAuthor.email.trim() === "";
  const able = mergeable && !waits && target !== undefined;

  const close = (next: boolean) => {
    if (busy) return;
    if (!next) {
      setTyped("");
      setFailure(undefined);
      setChosen(undefined);
    }
    onOpenChange(next);
  };

  return (
    <DialogShell
      alert={environment !== undefined}
      open={open}
      onOpenChange={close}
      className="max-w-[30rem] p-5"
      initialFocus={environment !== undefined ? field : undefined}
      finalFocus={finalFocus}
    >
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={async (event) => {
          event.preventDefault();
          event.stopPropagation();
          if (!exact || !able || busy || compared === undefined || target === undefined) return;
          setFailure(undefined);
          setBusy(true);
          setPreferences({ author });
          try {
            await mergeBranches(
              project.id,
              {
                expected: { source: compared.source.head, target: compared.target.head },
                author,
              },
              { source, target },
            );
            // Its branches moved: the settings and the editor read them again.
            void queryClient.invalidateQueries({ queryKey: getGetRepositoryQueryKey(project.id) });
            void queryClient.invalidateQueries({ queryKey: getListJobsQueryKey(project.id) });
            void readApplicationsAgain(queryClient, project.id);
            setTyped("");
            onOpenChange(false);
          } catch (error) {
            setFailure(refusal(error));
            void comparison.refetch();
          } finally {
            setBusy(false);
          }
        }}
      >
        <Dialog.Title className="text-base font-semibold">
          {t("branchMerge.title", { source })}
        </Dialog.Title>
        <Field>
          <FieldLabel htmlFor={`${id}-target`}>{t("branchMerge.target")}</FieldLabel>
          <Select
            id={`${id}-target`}
            value={target ?? ""}
            className="font-mono"
            disabled={targets.length === 0 || busy}
            onChange={(changed) => {
              setChosen(changed.target.value);
              setTyped("");
              setFailure(undefined);
            }}
          >
            {targets.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </Select>
        </Field>
        {targets.length === 0 && <Said>{t("branchMerge.alone")}</Said>}
        {target !== undefined && comparison.isPending && (
          <p role="status" className="text-sm text-muted-foreground">
            {t("compare.loading")}
          </p>
        )}
        {target !== undefined && compared === undefined && comparison.isError && (
          <LoadError onRetry={() => comparison.refetch()}>{t("compare.failed")}</LoadError>
        )}
        {compared !== undefined && (
          <>
            <Dialog.Description className="text-sm">
              {EFFECT[compared.state]}{" "}
              {mergeable &&
                compared.commits.total > 0 &&
                t("merge.commits", { count: compared.commits.total, target })}
            </Dialog.Description>
            {compared.state === "conflicts" && target !== undefined && (
              <ResolveBranchConflicts
                project={project}
                source={source}
                target={target}
                focusAfter={settledFocus}
                onSettled={() => void comparison.refetch()}
              />
            )}
            {compared.conflicts.length > 0 && (
              <ul aria-label={t("compare.conflicts")} className="flex list-disc flex-col pl-5">
                {compared.conflicts.map((path) => (
                  <li key={path} className="font-mono text-sm break-all">
                    {path}
                  </li>
                ))}
              </ul>
            )}
            {waits && (
              <p role="status" className="text-sm text-muted-foreground">
                {t("compare.writing.migrations", { branch: source })}
              </p>
            )}
          </>
        )}
        {authorMissing && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor={`${id}-name`}>{t("author")}</FieldLabel>
              <Input
                id={`${id}-name`}
                value={author.name}
                autoComplete="name"
                onChange={(event) => setAuthor({ ...author, name: event.target.value })}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-email`}>{t("email")}</FieldLabel>
              <Input
                id={`${id}-email`}
                type="email"
                value={author.email}
                autoComplete="email"
                onChange={(event) => setAuthor({ ...author, email: event.target.value })}
              />
            </Field>
          </div>
        )}
        {environment !== undefined && target !== undefined && (
          <Field>
            <FieldLabel htmlFor={`${id}-environment`}>
              <span>
                <Trans
                  t={t}
                  i18nKey="merge.confirm"
                  values={{ target, environment: environment.name }}
                  components={{ b: <strong className="font-semibold" /> }}
                />
              </span>
            </FieldLabel>
            <Input
              ref={field}
              id={`${id}-environment`}
              value={typed}
              autoComplete="off"
              spellCheck={false}
              aria-describedby={`${id}-hint`}
              onChange={(event) => setTyped(event.target.value)}
            />
            <FieldDescription id={`${id}-hint`}>{typeHint(environment.name)}</FieldDescription>
          </Field>
        )}
        {failure !== undefined && <Said>{failure}</Said>}
        <div className="flex flex-wrap justify-end gap-2 max-[30rem]:flex-col-reverse max-[30rem]:items-stretch">
          <Dialog.Close render={<Button variant="ghost" />} disabled={busy}>
            {t("back")}
          </Dialog.Close>
          <Button ref={settledFocus} type="submit" disabled={!exact || !able || busy}>
            <GitMerge aria-hidden /> {busy ? t("merge.merging") : t("merge.action")}
          </Button>
        </div>
        {environment !== undefined && <TypeAllHint done={exact}>{t("merge.typeAll")}</TypeAllHint>}
      </form>
    </DialogShell>
  );
}

function Said({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="text-sm text-destructive">
      {children}
    </p>
  );
}
