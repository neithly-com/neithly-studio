import { Dialog } from "@base-ui/react/dialog";
import {
  type CommitConvention,
  commitConventionSchema,
  createRepositorySchema,
  REPOSITORY_HOSTS,
  remoteSchema,
  type RepositoryHost,
  repositoryTokenSchema,
} from "@repo/schemas";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  CircleCheck,
  CircleX,
  Download,
  KeyRound,
  LoaderCircle,
  RefreshCw,
  TriangleAlert,
} from "lucide-react";
import { useId, useState } from "react";
import { Trans, useTranslation } from "react-i18next";

import {
  unlinkRemote,
  createRepository,
  fetchRepository,
  getGetRepositoryQueryKey,
  getListProjectsQueryKey,
  getReadRepositoryArchiveUrl,
  getReadRepositoryConnectionQueryKey,
  linkRemote,
  replaceRepositoryToken,
  setCommitConvention,
  setRepositoryHost,
  useGetRepository,
  useReadBranchProtection,
  useReadRepositoryConnection,
} from "#src/api/generated/api";
import type {
  Project,
  Repository,
  SetRepositoryHostBodyHost,
} from "#src/api/generated/api.schemas";
import {
  ConfirmActions,
  ConfirmHeading,
  Consequence,
  Consequences,
} from "#src/components/confirmation";
import { FormError } from "#src/components/form";
import { QueryState } from "#src/components/load-state";
import { repositoryRefusal } from "#src/components/repository-refusal";
import { Time } from "#src/components/time";
import { Button, buttonVariants } from "#src/components/ui/button";
import { Checkbox } from "#src/components/ui/checkbox";
import { DialogActions, DialogShell } from "#src/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "#src/components/ui/field";
import { IconButton } from "#src/components/ui/icon-button";
import { Input } from "#src/components/ui/input";
import { Segmented } from "#src/components/ui/segmented";
import { Select } from "#src/components/ui/select";
import { textLink } from "#src/components/ui/text-link";
import { WritersOnly } from "#src/components/writers-only";
import { i18n } from "#src/i18n/i18n";
import { wordsOf } from "#src/i18n/words";
import { fieldErrors } from "#src/lib/data/field-errors";
import { environmentSettingsLink } from "#src/lib/links";
import { useCanWrite } from "#src/lib/rights";
import { cn } from "#src/lib/utils";

// Where the pages that act on a repository read it from.
export { repositoryRefusal };

/** The name of each host, as the page says it. */
export const HOST_NAMES: Record<RepositoryHost, string> = wordsOf(
  ["github", "gitlab", "gitea", "forgejo", "git"],
  (host) => i18n.t(`repository:hosts.${host}`),
);

/**
 * The host an address names, as the API recognizes it before asking (ADR 0029); null for any other,
 * recognized once linked.
 */
export function hostOfAddress(url: string): RepositoryHost | null {
  try {
    const name = new URL(url.trim()).hostname.toLowerCase();
    if (name === "github.com" || name === "www.github.com") return "github";
    if (name === "gitlab.com" || name === "www.gitlab.com") return "gitlab";
    return null;
  } catch {
    return null;
  }
}

/** How a project gets its repository, as its fields hold it. */
export interface RepositoryStart {
  start: "empty" | "remote";
  defaultBranch: string;
  url: string;
  token: string;
  /** Adds the CI of the host of the address. */
  ci: boolean;
}

export const NEW_START: RepositoryStart = {
  start: "empty",
  defaultBranch: "main",
  url: "",
  token: "",
  ci: false,
};

/**
 * The body of `PUT /repository`: no remote for an empty address, no token for an empty one, and
 * the branch only for a new monorepo. A repository that exists keeps its own: its field is hidden,
 * and what it still holds must not stop the form.
 */
export function startBody({ start, defaultBranch, url, token, ci }: RepositoryStart) {
  return {
    start,
    ...(start === "empty" ? { defaultBranch } : {}),
    ...(url.trim() === "" && start === "empty"
      ? {}
      : {
          remote: {
            url,
            ...(token.trim() === "" ? {} : { token }),
            // A repository that exists has its own CI, or none: nothing is added to it.
            ...(start === "empty" ? ciOf(url, ci) : {}),
          },
        }),
  };
}

/** The CI asked for, by the host of the address: none for a host the tool writes none for. */
function ciOf(url: string, ci: boolean) {
  const host = hostOfAddress(url);
  return ci && (host === "github" || host === "gitlab") ? { ci: host } : {};
}

/** The box that adds the CI of the host of the address: not there for another host. */
export function CiField({
  url,
  checked,
  onChange,
}: {
  url: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const { t } = useTranslation("repository");
  const id = useId();
  const host = hostOfAddress(url);
  if (host !== "github" && host !== "gitlab") return null;
  return (
    <div className="flex items-start gap-2 border-t pt-3">
      <Checkbox
        id={id}
        checked={checked}
        aria-describedby={`${id}-hint`}
        className="mt-0.5"
        onChange={(event) => onChange(event.target.checked)}
      />
      <div className="flex flex-col gap-0.5">
        <label htmlFor={id} className="text-sm font-medium">
          {t(`ci.${host}.label`)}
        </label>
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {t(`ci.${host}.hint`)}
        </p>
      </div>
    </div>
  );
}

type StartErrors = Partial<Record<"defaultBranch" | "url" | "token", string>>;

/** What is wrong with the fields, by field. */
export function startErrors(value: RepositoryStart): StartErrors {
  const parsed = createRepositorySchema.safeParse(startBody(value));
  if (parsed.success) return {};
  return fieldErrors(parsed.error.issues, ([first, second]) =>
    first === "defaultBranch" ? "defaultBranch" : second === "token" ? "token" : "url",
  );
}

/**
 * The choice of where a project's code starts, and its fields: a new monorepo on a branch, with
 * an empty remote or none; or a remote that exists.
 */
export function RepositoryStartFields({
  value,
  errors,
  onChange,
}: {
  value: RepositoryStart;
  errors: StartErrors;
  onChange: (value: RepositoryStart) => void;
}) {
  const { t } = useTranslation(["repository", "projects"]);
  const id = useId();
  const empty = value.start === "empty";
  const set = (change: Partial<RepositoryStart>) => onChange({ ...value, ...change });
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <span id={`${id}-start`} className="text-sm font-medium">
          {t("start.title")}
        </span>
        <Segmented
          label={t("start.title")}
          value={value.start}
          options={[
            { value: "empty", label: t("projects:new.scratch") },
            { value: "remote", label: t("projects:new.link") },
          ]}
          onChange={(start) => set({ start })}
          aria-describedby={`${id}-start-hint`}
        />
        <p id={`${id}-start-hint`} className="text-sm text-muted-foreground">
          {empty ? t("start.scratchHint") : t("start.linkHint")}
        </p>
      </div>
      {empty && (
        <Field data-invalid={errors.defaultBranch !== undefined}>
          <FieldLabel htmlFor={`${id}-branch`}>{t("projects:new.mainBranch")}</FieldLabel>
          <Input
            id={`${id}-branch`}
            value={value.defaultBranch}
            autoComplete="off"
            spellCheck={false}
            className="font-mono"
            aria-invalid={errors.defaultBranch !== undefined}
            onChange={(event) => set({ defaultBranch: event.target.value })}
          />
          {errors.defaultBranch !== undefined && (
            <FieldError errors={[{ message: errors.defaultBranch }]} />
          )}
        </Field>
      )}
      <RemoteFields
        url={value.url}
        token={value.token}
        ci={empty ? value.ci : undefined}
        errors={errors}
        optional={empty}
        onChange={(remote) => set(remote)}
      />
      {empty && value.url.trim() === "" && (
        <p className="flex items-start gap-2 text-sm text-muted-foreground">
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-status-waiting" />
          {t("start.noRemoteHint")}
        </p>
      )}
    </div>
  );
}

/** The address of a remote and its token. */
function RemoteFields({
  url,
  token,
  ci,
  errors,
  optional,
  tokenOnce = false,
  onChange,
}: {
  url: string;
  token: string;
  /** None for a repository that exists, which gets no CI. */
  ci?: boolean;
  errors: StartErrors;
  /** The address may stay empty: then the project has no remote. */
  optional: boolean;
  /** The token given once, in a dialog, and never shown again (#546), rather than a field. */
  tokenOnce?: boolean;
  onChange: (value: { url?: string; token?: string; ci?: boolean }) => void;
}) {
  const { t } = useTranslation(["repository", "projects"]);
  const id = useId();
  return (
    <div className="flex flex-col gap-4">
      <Field data-invalid={errors.url !== undefined}>
        <FieldLabel htmlFor={`${id}-url`}>
          {optional ? (
            <Trans
              t={t}
              i18nKey="remote.urlOptional"
              components={{ optional: <span className="font-normal text-muted-foreground" /> }}
            />
          ) : (
            t("projects:new.url")
          )}
        </FieldLabel>
        <Input
          id={`${id}-url`}
          type="url"
          value={url}
          placeholder="https://github.com/team/project.git"
          autoComplete="off"
          spellCheck={false}
          aria-invalid={errors.url !== undefined}
          aria-describedby={`${id}-url-hint`}
          onChange={(event) => onChange({ url: event.target.value })}
        />
        <FieldDescription id={`${id}-url-hint`}>
          {optional ? t("remote.urlOptionalHint") : t("remote.urlHint")}
        </FieldDescription>
        {errors.url !== undefined && <FieldError errors={[{ message: errors.url }]} />}
      </Field>
      {tokenOnce ? (
        <TokenOnce
          given={token !== ""}
          error={errors.token}
          host={hostOfAddress(url)}
          ci={ci}
          onGive={(value) => onChange({ token: value })}
        />
      ) : (
        <TokenField
          value={token}
          error={errors.token}
          host={hostOfAddress(url)}
          ci={ci}
          onChange={(value) => onChange({ token: value })}
        />
      )}
      {ci !== undefined && (
        <CiField url={url} checked={ci} onChange={(value) => onChange({ ci: value })} />
      )}
    </div>
  );
}

/**
 * The token of a remote to link, given once in a dialog: the form then says only that it is given,
 * never what it is, and it can be given again.
 */
export function TokenOnce({
  given,
  error,
  host,
  ci,
  onGive,
}: {
  ci?: boolean | undefined;
  given: boolean;
  error: string | undefined;
  host: RepositoryHost | null;
  onGive: (token: string) => void;
}) {
  const { t } = useTranslation("repository");
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <Field data-invalid={error !== undefined}>
      <span id={`${id}-label`} className="text-sm font-medium">
        {t("token.label")}
      </span>
      <div
        role="group"
        aria-labelledby={`${id}-label`}
        aria-describedby={`${id}-hint`}
        className={cn(
          "flex min-h-11 items-center justify-between gap-3 rounded-lg border px-3 py-1.5",
          error !== undefined && "border-destructive",
        )}
      >
        <span className={cn("flex items-center gap-2 text-sm", !given && "text-muted-foreground")}>
          <KeyRound
            aria-hidden
            className={cn("size-4 shrink-0", given && "text-status-completed")}
          />
          {given ? t("token.given") : t("token.notGiven")}
        </span>
        {/* Refused, it is what the form gives the focus to. */}
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-invalid={error !== undefined}
          onClick={() => setOpen(true)}
        >
          {given ? t("token.change") : t("token.give")}
        </Button>
      </div>
      <FieldDescription id={`${id}-hint`}>
        {tokenRights(host, ci)} {t("token.hidden")}
      </FieldDescription>
      {error !== undefined && <FieldError errors={[{ message: error }]} />}
      <TokenDialog
        open={open}
        onOpenChange={setOpen}
        title={t("token.giveTitle")}
        host={host}
        ci={ci}
        submit={t("token.confirm")}
        onToken={async (token) => {
          onGive(token);
          return undefined;
        }}
      />
    </Field>
  );
}

/**
 * A dialog that takes a token: checked by its schema, then handed to `onToken`, which answers why
 * it is refused, or nothing to close the dialog. The field is empty each time it opens.
 */
function TokenDialog({
  open,
  onOpenChange,
  title,
  hint,
  host,
  ci,
  submit,
  onToken,
}: {
  ci?: boolean | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  hint?: string;
  host: RepositoryHost | null;
  submit: string;
  onToken: (token: string) => Promise<string | undefined>;
}) {
  const { t } = useTranslation(["repository", "common"]);
  const [token, setToken] = useState("");
  const [error, setError] = useState<string>();
  const [failure, setFailure] = useState<string>();
  const [sending, setSending] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setToken("");
      setError(undefined);
      setFailure(undefined);
    }
  }
  return (
    <DialogShell
      open={open}
      onOpenChange={(next) => {
        if (!sending) onOpenChange(next);
      }}
      className="max-w-[32rem] p-5"
    >
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={async (event) => {
          event.preventDefault();
          event.stopPropagation();
          setFailure(undefined);
          const parsed = repositoryTokenSchema.safeParse(token);
          if (!parsed.success) {
            setError(parsed.error.issues[0]?.message);
            return;
          }
          setError(undefined);
          setSending(true);
          try {
            const refused = await onToken(parsed.data);
            if (refused === undefined) onOpenChange(false);
            else setFailure(refused);
          } finally {
            setSending(false);
          }
        }}
      >
        <Dialog.Title className="text-base font-semibold">{title}</Dialog.Title>
        <TokenField value={token} error={error} host={host} ci={ci} onChange={setToken} />
        {hint !== undefined && <p className="text-sm text-muted-foreground">{hint}</p>}
        <FormError message={failure} />
        <DialogActions>
          <Dialog.Close render={<Button type="button" variant="ghost" />} disabled={sending}>
            {t("common:actions.cancel")}
          </Dialog.Close>
          <Button type="submit" disabled={sending}>
            {sending ? t("common:checking") : submit}
          </Button>
        </DialogActions>
      </form>
    </DialogShell>
  );
}

/** The rights a token needs, at the host it is for (ADR 0029). */
function tokenRights(host: RepositoryHost | null, ci = false) {
  switch (host) {
    case "github":
      // GitHub asks a right of its own to write a workflow file.
      return ci
        ? i18n.t("repository:token.rights.githubCi")
        : i18n.t("repository:token.rights.github");
    case "gitlab":
      // `read_api` reads which branches are protected, `write_repository` pushes.
      return i18n.t("repository:token.rights.gitlab");
    case "gitea":
    case "forgejo":
      // Their pull requests are under the scope of repositories, with the files.
      return i18n.t("repository:token.rights.gitea", { host: HOST_NAMES[host] });
    default:
      return i18n.t("repository:token.rights.other");
  }
}

export function TokenField({
  value,
  error,
  label,
  host,
  ci,
  onChange,
}: {
  ci?: boolean | undefined;
  value: string;
  error: string | undefined;
  label?: string;
  /** The host of the repository, known or read from its address: it says the rights to give. */
  host: RepositoryHost | null;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation("repository");
  const id = useId();
  return (
    <Field data-invalid={error !== undefined}>
      <FieldLabel htmlFor={`${id}-token`}>{label ?? t("token.label")}</FieldLabel>
      <Input
        id={`${id}-token`}
        type="password"
        value={value}
        autoComplete="off"
        spellCheck={false}
        aria-invalid={error !== undefined}
        aria-describedby={`${id}-token-hint`}
        onChange={(event) => onChange(event.target.value)}
      />
      <FieldDescription id={`${id}-token-hint`}>
        {tokenRights(host, ci)} {t("token.hidden")}
      </FieldDescription>
      {error !== undefined && <FieldError errors={[{ message: error }]} />}
    </Field>
  );
}

/** The repository in the page's cache, as the last answer gave it. */
function useKeepRepository(projectId: string) {
  const queryClient = useQueryClient();
  return (repository: Repository) => {
    queryClient.setQueryData(getGetRepositoryQueryKey(projectId), repository);
    // A token replaced, a remote linked or fetched: the state of the connection is asked again.
    void queryClient.invalidateQueries({
      queryKey: getReadRepositoryConnectionQueryKey(projectId),
    });
  };
}

/**
 * The repository of a project: how it starts when it has none; its remote and its token once it
 * has one. Its branches are managed in the editor only (#490).
 */
export function RepositorySection({ project }: { project: Project }) {
  const { t } = useTranslation(["repository", "projects"]);
  const id = useId();
  const canWrite = useCanWrite();
  const query = useGetRepository(project.id);
  // One card per subject, as the other tabs: the repository, the convention of its commits, the
  // branches of its environments.
  return (
    <div className="flex flex-col gap-4">
      <section
        id="depot"
        aria-labelledby={`${id}-title`}
        className="flex scroll-mt-[calc(var(--header-h)+1rem)] flex-col gap-4 rounded-xl border bg-card p-4"
      >
        <h2 id={`${id}-title`} className="text-base font-semibold">
          {t("projects:settings.tabs.repository")}
        </h2>
        <QueryState query={query} loading={t("loading")} error={t("failed")}>
          {(repository) =>
            repository.createdAt === null ? (
              canWrite ? (
                <StartRepository project={project} />
              ) : (
                <p className="text-sm">{t("noneRead")}</p>
              )
            ) : (
              <RepositoryDetails
                project={project}
                repository={repository}
                onRetry={() => void query.refetch()}
              />
            )
          }
        </QueryState>
      </section>
      {query.data !== undefined && query.data.createdAt !== null && (
        <CommitConventionSetting
          project={project}
          convention={query.data.commitConvention as CommitConvention}
        />
      )}
      <EnvironmentBranches project={project} repository={query.data} />
    </div>
  );
}

/** The environments a promotion moves the branch of (ADR 0029): `dev` to Staging, then to Production. */
const PROMOTED = new Set(["staging", "production"]);

/**
 * The branch of each environment, and whether it is protected: read here, set in the form of the
 * environment (ADR 0020). A branch the repository does not have is said, once its branches are
 * read: with the executor down, nothing is known of them.
 */
function EnvironmentBranches({
  project,
  repository,
}: {
  project: Project;
  repository: Repository | undefined;
}) {
  const { t } = useTranslation(["repository", "common"]);
  const id = useId();
  if (project.environments.length === 0) return null;
  const branches = repository?.workspace?.branches;
  const names = branches === undefined ? null : new Set(branches.map((branch) => branch.name));
  return (
    <section
      aria-labelledby={`${id}-title`}
      className="flex flex-col gap-2 rounded-xl border bg-card p-4"
    >
      <h2 id={`${id}-title`} className="text-base font-semibold">
        {t("branches.ofEnvironments")}
      </h2>
      {/* At 320 px, its four columns hold beside each other with these gaps: what the host says goes under the tool's own answer, not in a column. */}
      <table aria-labelledby={`${id}-title`} className="w-full text-sm">
        <thead className="text-left text-xs text-muted-foreground">
          <tr>
            <th className="py-1 pr-2 font-medium">{t("common:words.environment")}</th>
            <th className="py-1 pr-2 font-medium">{t("common:fields.branch")}</th>
            <th className="py-1 pr-2 font-medium">{t("branches.protected")}</th>
            <th className="py-1 font-medium">
              <span className="sr-only">{t("branches.setting")}</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {project.environments.map((environment) => (
            <tr key={environment.id}>
              <td className="py-1.5 pr-2">{environment.name}</td>
              <td className="py-1.5 pr-2 font-mono">
                {environment.branch === null ? (
                  <span className="text-muted-foreground">—</span>
                ) : (
                  <span>{environment.branch}</span>
                )}
                {environment.branch !== null &&
                  names !== null &&
                  !names.has(environment.branch) && (
                    <>
                      {" "}
                      <span className="font-sans text-xs text-muted-foreground">
                        {PROMOTED.has(environment.slug)
                          ? t("branches.absentUntilMerge")
                          : t("branches.absent")}
                      </span>
                    </>
                  )}
              </td>
              <td className="py-1.5 pr-2">
                {environment.protected ? t("common:yes") : t("common:no")}
                <ProtectedAtHost
                  project={project}
                  branch={environment.branch}
                  toolProtects={environment.protected}
                  linked={
                    repository?.remote != null &&
                    environment.branch !== null &&
                    names?.has(environment.branch) === true
                  }
                />
              </td>
              <td className="py-1.5 text-right">
                <WritersOnly>
                  <Link
                    {...environmentSettingsLink({
                      project: project.slug,
                      environment: environment.slug,
                    })}
                    className={cn("hit-area", textLink)}
                  >
                    <Trans
                      t={t}
                      i18nKey="branches.edit"
                      values={{ name: environment.name }}
                      components={{ hidden: <span className="sr-only" /> }}
                    />
                  </Link>
                </WritersOnly>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <WritersOnly>
        <p className="text-xs text-muted-foreground">{t("branches.hint")}</p>
      </WritersOnly>
    </section>
  );
}

/**
 * Whether the host of the remote protects the branch of an environment, as its API says (#570,
 * ADR 0057). Only asked with a remote and a branch the repository has (`linked`); a branch the tool protects
 * and the host leaves open is said, since the host is where a push is refused.
 */
function ProtectedAtHost({
  project,
  branch,
  toolProtects,
  linked,
}: {
  project: Project;
  branch: string | null;
  toolProtects: boolean;
  linked: boolean;
}) {
  const { t } = useTranslation(["repository", "common"]);
  const enabled = linked && branch !== null;
  const read = useReadBranchProtection(
    project.id,
    { branch: branch ?? "" },
    { query: { enabled, retry: false, staleTime: 60_000 } },
  );
  if (!enabled || read.isPending) return null;
  const state = read.data?.state;
  if (state === undefined || state === "unknown") {
    return (
      <span className="block text-xs text-muted-foreground">
        {t("branches.hostUnknown")}
        {read.data?.reason !== undefined && <span className="block">{read.data.reason}</span>}
      </span>
    );
  }
  if (state === "unsupported" || state === "no_remote") return null;
  return (
    <span className="block text-xs text-muted-foreground">
      {state === "protected"
        ? t("branches.hostProtected")
        : toolProtects
          ? t("branches.hostOpen")
          : t("branches.hostUnprotected")}
    </span>
  );
}

function StartRepository({ project }: { project: Project }) {
  const { t } = useTranslation(["repository", "projects"]);
  const keep = useKeepRepository(project.id);
  const queryClient = useQueryClient();
  const [value, setValue] = useState(NEW_START);
  const [errors, setErrors] = useState<StartErrors>({});
  const [failure, setFailure] = useState<string>();
  const [sending, setSending] = useState(false);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={async (event) => {
        event.preventDefault();
        setFailure(undefined);
        const found = startErrors(value);
        setErrors(found);
        if (Object.keys(found).length > 0) return;
        setSending(true);
        try {
          keep(await createRepository(project.id, createRepositorySchema.parse(startBody(value))));
          // Production now follows the main branch of the repository (J7): its row says so.
          void queryClient.invalidateQueries({ queryKey: getListProjectsQueryKey() });
        } catch (error) {
          setFailure(repositoryRefusal(error));
        } finally {
          setSending(false);
        }
      }}
    >
      <p className="text-sm">{t("none")}</p>
      <RepositoryStartFields value={value} errors={errors} onChange={setValue} />
      <FormError message={failure} />
      <div className="flex justify-end">
        <Button type="submit" disabled={sending}>
          {sending ? t("creating") : t("projects:new.createRepository")}
        </Button>
      </div>
    </form>
  );
}

function RepositoryDetails({
  project,
  repository,
  onRetry,
}: {
  project: Project;
  repository: Repository;
  onRetry: () => void;
}) {
  const { t } = useTranslation(["repository", "common"]);
  const canWrite = useCanWrite();
  return (
    <div className="flex flex-col gap-5">
      {repository.remote === null ? (
        canWrite ? (
          <LinkRemote project={project} />
        ) : (
          <p className="text-sm">{t("remote.none")}</p>
        )
      ) : (
        <RemoteDetails project={project} repository={repository} />
      )}
      {repository.workspace === null ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
          <p className="text-sm">{t("branches.unreadable")}</p>
          <Button type="button" variant="outline" size="sm" onClick={onRetry}>
            <RefreshCw aria-hidden /> {t("common:actions.retry")}
          </Button>
        </div>
      ) : (
        <DownloadCode project={project} workspace={repository.workspace} />
      )}
    </div>
  );
}

/**
 * The code of the project as a zip, where the texts about deleting a project send its reader: the
 * branch Dev runs, which holds the latest work, else the main one.
 */
function DownloadCode({
  project,
  workspace,
}: {
  project: Project;
  workspace: NonNullable<Repository["workspace"]>;
}) {
  const { t } = useTranslation(["repository", "editor"]);
  const dev = project.environments.find((environment) => environment.deployedByTool)?.branch;
  const branch =
    workspace.branches.find((candidate) => candidate.name === dev)?.name ?? workspace.defaultBranch;
  return (
    <div className="flex flex-col items-start gap-2 text-sm">
      <p className="text-muted-foreground">
        {t("branches.main", { branch: workspace.defaultBranch })}
      </p>
      <a
        href={getReadRepositoryArchiveUrl(project.id, { branch })}
        download=""
        className={cn(buttonVariants({ variant: "outline", size: "sm" }), "hit-area")}
      >
        <Download aria-hidden /> {t("editor:branch.download", { branch })}
      </a>
    </div>
  );
}

const CONVENTION_KINDS = [
  "none",
  "conventional",
  "pattern",
] as const satisfies CommitConvention["kind"][];

/**
 * The convention the titles of the commits of the project follow (ADR 0020): checked in the
 * window of the commit, and refused by the server. The commits of the tool are not held to it.
 */
function CommitConventionSetting({
  project,
  convention,
}: {
  project: Project;
  convention: CommitConvention;
}) {
  const { t } = useTranslation(["repository", "common"]);
  const canWrite = useCanWrite();
  const id = useId();
  const keep = useKeepRepository(project.id);
  const [kind, setKind] = useState(convention.kind);
  const [pattern, setPattern] = useState(convention.kind === "pattern" ? convention.pattern : "");
  const [error, setError] = useState<string>();
  const [failure, setFailure] = useState<string>();
  const [sending, setSending] = useState(false);
  const [saved, setSaved] = useState(false);
  const unchanged =
    kind === convention.kind &&
    (kind !== "pattern" || pattern === (convention as { pattern?: string }).pattern);
  return (
    <form
      noValidate
      aria-labelledby={`${id}-title`}
      className="flex flex-col gap-3 rounded-xl border bg-card p-4"
      onSubmit={async (event) => {
        event.preventDefault();
        setFailure(undefined);
        setSaved(false);
        const parsed = commitConventionSchema.safeParse(
          kind === "pattern" ? { kind, pattern } : { kind },
        );
        if (!parsed.success) {
          setError(parsed.error.issues[0]?.message);
          return;
        }
        setError(undefined);
        setSending(true);
        try {
          keep(await setCommitConvention(project.id, parsed.data));
          setSaved(true);
        } catch (failed) {
          setFailure(repositoryRefusal(failed));
        } finally {
          setSending(false);
        }
      }}
    >
      <h2 id={`${id}-title`} className="text-base font-semibold">
        {t("convention.title")}
      </h2>
      <Segmented
        label={t("convention.label")}
        value={kind}
        options={CONVENTION_KINDS.map((each) => ({
          value: each,
          label: t(`convention.kinds.${each}`),
        }))}
        onChange={(next) => {
          setKind(next);
          setSaved(false);
        }}
        disabled={!canWrite}
        aria-describedby={`${id}-hint`}
      />
      {kind === "pattern" && (
        <Field data-invalid={error !== undefined}>
          <FieldLabel htmlFor={`${id}-pattern`}>{t("convention.kinds.pattern")}</FieldLabel>
          <Input
            id={`${id}-pattern`}
            value={pattern}
            disabled={!canWrite}
            className="font-mono"
            placeholder="^\\[[A-Z]+-\\d+\\] "
            aria-invalid={error !== undefined}
            onChange={(event) => {
              setPattern(event.target.value);
              setSaved(false);
            }}
          />
          <FieldDescription>{t("convention.patternHint")}</FieldDescription>
          {error !== undefined && <FieldError errors={[{ message: error }]} />}
        </Field>
      )}
      <p id={`${id}-hint`} className="text-xs text-muted-foreground">
        {t(`convention.hints.${kind}`)} {t("convention.toolExempt")}
      </p>
      <FormError message={failure} />
      <WritersOnly>
        <div className="flex items-center justify-end gap-3">
          {saved && (
            <p role="status" className="text-sm text-muted-foreground">
              {t("common:saved")}
            </p>
          )}
          <Button type="submit" size="sm" disabled={sending || unchanged}>
            {sending ? t("common:saving") : t("common:actions.save")}
          </Button>
        </div>
      </WritersOnly>
    </form>
  );
}

function LinkRemote({ project }: { project: Project }) {
  const { t } = useTranslation("repository");
  const keep = useKeepRepository(project.id);
  const [remote, setRemote] = useState({ url: "", token: "", ci: false });
  const [errors, setErrors] = useState<StartErrors>({});
  const [failure, setFailure] = useState<string>();
  const [sending, setSending] = useState(false);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={async (event) => {
        event.preventDefault();
        setFailure(undefined);
        const body = {
          url: remote.url,
          ...(remote.token.trim() === "" ? {} : { token: remote.token }),
          ...ciOf(remote.url, remote.ci),
        };
        const parsed = remoteSchema.safeParse(body);
        if (!parsed.success) {
          setErrors(
            fieldErrors(parsed.error.issues, ([first]) => (first === "token" ? "token" : "url")),
          );
          return;
        }
        setErrors({});
        setSending(true);
        try {
          keep(await linkRemote(project.id, parsed.data));
        } catch (error) {
          setFailure(repositoryRefusal(error));
        } finally {
          setSending(false);
        }
      }}
    >
      {/* That the code has no remote, the state of the project says it in the header. */}
      <p className="text-sm text-muted-foreground">{t("remote.linkHint")}</p>
      <RemoteFields
        url={remote.url}
        token={remote.token}
        ci={remote.ci}
        errors={errors}
        optional={false}
        tokenOnce
        onChange={(change) => setRemote((current) => ({ ...current, ...change }))}
      />
      <FormError message={failure} />
      <div className="flex justify-end">
        <Button type="submit" disabled={sending}>
          {sending ? t("remote.pushing") : t("remote.link")}
        </Button>
      </div>
    </form>
  );
}

function RemoteDetails({ project, repository }: { project: Project; repository: Repository }) {
  const { t } = useTranslation("repository");
  const keep = useKeepRepository(project.id);
  const remote = repository.remote!;
  const [fetching, setFetching] = useState(false);
  const [fetchFailure, setFetchFailure] = useState<string>();
  const [replacing, setReplacing] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [unlinking, setUnlinking] = useState(false);
  return (
    <div className="flex flex-col gap-4">
      <dl className="grid gap-x-4 gap-y-2 text-sm @lg/page:grid-cols-[auto_1fr]">
        <dt className="text-muted-foreground">{t("remote.address")}</dt>
        <dd className="min-w-0 font-mono break-all">{remote.url}</dd>
        <dt className="text-muted-foreground">{t("remote.host")}</dt>
        <dd>
          {remote.host === null ? (
            t("remote.hostUnknown")
          ) : (
            <>
              {remote.host.chosen
                ? t("remote.hostChosen", { host: HOST_NAMES[remote.host.kind] })
                : t("remote.hostRecognised", { host: HOST_NAMES[remote.host.kind] })}
            </>
          )}
        </dd>
        <dt className="text-muted-foreground">{t("token.short")}</dt>
        <dd>
          {remote.tokenHint === null ? (
            t("token.none")
          ) : (
            <Trans
              t={t}
              i18nKey="token.masked"
              values={{ end: remote.tokenHint }}
              components={{
                code: <code className="font-mono" />,
                date: <Time value={remote.tokenSetAt} />,
              }}
            />
          )}
        </dd>
        <dt className="text-muted-foreground">{t("connection.label")}</dt>
        <dd>
          <ConnectionState projectId={project.id} />
        </dd>
        <dt className="text-muted-foreground">{t("remote.lastFetch")}</dt>
        <dd>
          <Time value={repository.fetchedAt} />
        </dd>
      </dl>
      <WritersOnly>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={fetching}
            onClick={async () => {
              setFetchFailure(undefined);
              setFetching(true);
              try {
                keep(await fetchRepository(project.id));
              } catch (error) {
                setFetchFailure(repositoryRefusal(error));
              } finally {
                setFetching(false);
              }
            }}
          >
            <RefreshCw aria-hidden /> {fetching ? t("remote.fetching") : t("remote.fetch")}
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => setReplacing(true)}>
            {remote.tokenHint === null ? t("token.give") : t("token.replace")}
          </Button>
          {!choosing && (
            <Button type="button" variant="outline" size="sm" onClick={() => setChoosing(true)}>
              {t("remote.correctHost")}
            </Button>
          )}
          <Button
            type="button"
            variant="destructive"
            size="sm"
            className="ml-auto"
            onClick={() => setUnlinking(true)}
          >
            {t("remote.unlink")}
          </Button>
        </div>
      </WritersOnly>
      <FormError message={fetchFailure} />
      {choosing && (
        <ChooseHost
          project={project}
          current={remote.host?.kind ?? null}
          onDone={(repository) => {
            if (repository) keep(repository);
            setChoosing(false);
          }}
        />
      )}
      <UnlinkDialog
        open={unlinking}
        onOpenChange={setUnlinking}
        address={remote.url}
        onUnlink={async () => {
          try {
            keep(await unlinkRemote(project.id));
            return undefined;
          } catch (failed) {
            return repositoryRefusal(failed);
          }
        }}
      />
      <TokenDialog
        open={replacing}
        onOpenChange={setReplacing}
        title={remote.tokenHint === null ? t("token.give") : t("token.replace")}
        hint={t("token.checkHint")}
        host={remote.host?.kind ?? hostOfAddress(remote.url)}
        submit={t("token.confirm")}
        onToken={async (token) => {
          try {
            keep(await replaceRepositoryToken(project.id, { token }));
            return undefined;
          } catch (failed) {
            return repositoryRefusal(failed);
          }
        }}
      />
    </div>
  );
}

/** « Délier le dépôt », asked once: the address and the token go, the code stays. */
function UnlinkDialog({
  open,
  onOpenChange,
  address,
  onUnlink,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  address: string;
  /** Answers why it is refused, or nothing once done. */
  onUnlink: () => Promise<string | undefined>;
}) {
  const { t } = useTranslation(["repository", "common"]);
  const [failure, setFailure] = useState<string>();
  const [sending, setSending] = useState(false);
  return (
    <DialogShell
      alert
      open={open}
      onOpenChange={(next) => {
        if (sending) return;
        setFailure(undefined);
        onOpenChange(next);
      }}
      className="flex w-[min(calc(100vw-2rem),28rem)] flex-col gap-4 p-5"
    >
      <ConfirmHeading title={t("remote.unlinkTitle")} target={address} />
      <Consequences>
        <Consequence tone="kept">{t("remote.unlinkKept")}</Consequence>
      </Consequences>
      <FormError message={failure} />
      <ConfirmActions>
        <Dialog.Close render={<Button type="button" variant="ghost" />} disabled={sending}>
          {t("common:actions.cancel")}
        </Dialog.Close>
        <Button
          type="button"
          variant="destructive"
          disabled={sending}
          onClick={async () => {
            setSending(true);
            const refused = await onUnlink();
            setSending(false);
            setFailure(refused);
            if (refused === undefined) onOpenChange(false);
          }}
        >
          {t("remote.unlinkConfirm")}
        </Button>
      </ConfirmActions>
    </DialogShell>
  );
}

/**
 * The host of the remote, chosen by hand when the tool got it wrong, or recognized again from its
 * address and its token (ADR 0029). A refusal keeps the host as it was.
 */
function ChooseHost({
  project,
  current,
  onDone,
}: {
  project: Project;
  current: RepositoryHost | null;
  onDone: (repository?: Repository) => void;
}) {
  const { t } = useTranslation(["repository", "common"]);
  const id = useId();
  const [choice, setChoice] = useState<SetRepositoryHostBodyHost>(current ?? "auto");
  const [failure, setFailure] = useState<string>();
  const [sending, setSending] = useState(false);
  return (
    <form
      noValidate
      className="flex flex-col gap-3 rounded-lg border p-3"
      onSubmit={async (event) => {
        event.preventDefault();
        setFailure(undefined);
        setSending(true);
        try {
          onDone(await setRepositoryHost(project.id, { host: choice }));
        } catch (failed) {
          setFailure(repositoryRefusal(failed));
        } finally {
          setSending(false);
        }
      }}
    >
      <Field>
        <FieldLabel htmlFor={`${id}-host`}>{t("remote.host")}</FieldLabel>
        <Select
          id={`${id}-host`}
          value={choice}
          aria-describedby={`${id}-host-hint`}
          onChange={(event) => setChoice(event.target.value as SetRepositoryHostBodyHost)}
        >
          {REPOSITORY_HOSTS.map((kind) => (
            <option key={kind} value={kind}>
              {HOST_NAMES[kind]}
            </option>
          ))}
          <option value="auto">{t("remote.recogniseHost")}</option>
        </Select>
        <FieldDescription id={`${id}-host-hint`}>{t("remote.recogniseHint")}</FieldDescription>
      </Field>
      <FormError message={failure} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={() => onDone()}>
          {t("common:actions.cancel")}
        </Button>
        <Button type="submit" disabled={sending}>
          {sending ? (
            t("common:saving")
          ) : (
            <Trans
              t={t}
              i18nKey="remote.saveHost"
              components={{ hidden: <span className="sr-only" /> }}
            />
          )}
        </Button>
      </div>
    </form>
  );
}

/**
 * Whether the remote answers with the token kept, asked as the page opens and again on demand:
 * its state in a word and a colour, and what to do when it does not.
 */
function ConnectionState({ projectId }: { projectId: string }) {
  const { t } = useTranslation("repository");
  const query = useReadRepositoryConnection(projectId, {
    query: { retry: false, refetchOnWindowFocus: false },
  });
  const state = query.isFetching
    ? "checking"
    : (query.data?.state ?? (query.isError ? "unknown" : "checking"));
  const icon = {
    checking: (
      <LoaderCircle aria-hidden className="size-4 shrink-0 animate-spin text-muted-foreground" />
    ),
    connected: <CircleCheck aria-hidden className="size-4 shrink-0 text-status-completed" />,
    auth: <CircleX aria-hidden className="size-4 shrink-0 text-status-failed" />,
    failed: <CircleX aria-hidden className="size-4 shrink-0 text-status-failed" />,
    unreachable: <TriangleAlert aria-hidden className="size-4 shrink-0 text-status-waiting" />,
    unknown: <TriangleAlert aria-hidden className="size-4 shrink-0 text-status-waiting" />,
  }[state];
  return (
    <span className="flex min-h-6 items-center gap-2">
      {icon}
      <span role="status" className="min-w-0">
        {t(`connection.${state}`)}
      </span>
      {state !== "checking" && (
        <IconButton
          label={t("connection.checkAgain")}
          className="-my-1 shrink-0"
          onClick={() => void query.refetch()}
        >
          <RefreshCw aria-hidden />
        </IconButton>
      )}
    </span>
  );
}
