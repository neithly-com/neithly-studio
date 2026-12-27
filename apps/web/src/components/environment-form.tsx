import { Dialog } from "@base-ui/react/dialog";
import { saveEnvironmentSchema, servesAdmin } from "@repo/schemas";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useId, useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";

import {
  getListProjectsQueryKey,
  getReadDevVariablesQueryKey,
  getReadEnvironmentHealthQueryKey,
  getReadEnvironmentVariablesQueryKey,
  saveEnvironment,
  useGetRepository,
} from "#src/api/generated/api";
import type { Environment, Project, Projects } from "#src/api/generated/api.schemas";
import { AppearanceFields } from "#src/components/appearance-fields";
import { BranchSelect } from "#src/components/branch-select";
import {
  ConfirmActions,
  ConfirmHeading,
  Consequence,
  Consequences,
} from "#src/components/confirmation";
import {
  type DeploymentApplication,
  type DeploymentDraft,
  DeploymentFields,
  deploymentInput,
  emptyDeployment,
  emptyKey,
  EnvironmentKeyField,
  type KeptDeployment,
  type KeyDraft,
  missingKey,
  reached,
  resultOk,
  resultShort,
  resultText,
  retests,
  testBody,
  useConnectionTests,
  waitsForKey,
} from "#src/components/deployment-fields";
import { DevReset } from "#src/components/dev-reset";
import { DevVariablesCard, emptyVariables, variablesChange } from "#src/components/dev-variables";
import { FormError } from "#src/components/form";
import { repositoryRefusal } from "#src/components/repository-settings";
import { TypedConfirmation } from "#src/components/typed-confirmation";
import { Button, buttonVariants } from "#src/components/ui/button";
import { DialogShell } from "#src/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "#src/components/ui/field";
import { Input } from "#src/components/ui/input";
import { Switch } from "#src/components/ui/switch";
import { textLink } from "#src/components/ui/text-link";
import { WritersOnly } from "#src/components/writers-only";
import { i18n } from "#src/i18n/i18n";
import { answeredProblem } from "#src/lib/api-error";
import { fieldErrors } from "#src/lib/data/field-errors";
import { overviewLink } from "#src/lib/links";
import { useCanWrite, useIsAdmin } from "#src/lib/rights";
import { useStaysOn } from "#src/lib/ui/stays-on";
import { cn } from "#src/lib/utils";

/** What the form refused, by field: `name`, `branch`, `key`, `<application id>.url`. */
type Errors = Record<string, string>;

/** What an environment deploys of each application, as the form starts from it. */
function draftsOf(project: Project, environment: Environment) {
  return Object.fromEntries(
    project.applications.map((application) => {
      const deployment = environment.deployments.find(
        (candidate) => candidate.applicationId === application.id,
      );
      const draft: DeploymentDraft = {
        ...emptyDeployment(),
        deployed: deployment !== undefined,
        url: deployment?.url ?? "",
        connected: deployment?.connected ?? true,
      };
      return [application.id, draft];
    }),
  );
}

/**
 * What an environment is, fixed with its project (ADR 0020): said on its form, which changes its
 * name, its branch and its addresses, not that.
 */
function kindOf(environment: Environment) {
  if (environment.readByBrowser) {
    return {
      label: i18n.t("environments:form.localTitle"),
      text: i18n.t("environments:form.localHint"),
    };
  }
  if (environment.deployedByTool) {
    return {
      label: i18n.t("environments:form.devTitle"),
      text: i18n.t("environments:form.devHint"),
    };
  }
  return {
    label: i18n.t("environments:form.yoursTitle"),
    text: i18n.t("environments:form.yoursHint"),
  };
}

/** Why the server refused, in the words of the page. */
function refusalOf(error: unknown) {
  // The generated client keeps the body of the answer in `info`: what the server said. Two
  // refusals have words of the form; another problem is the executor's, which deploys Dev as it
  // is saved, or any refusal of the API: said as the repository says it.
  const problem = answeredProblem(error);
  if (problem === "environment_name_taken") {
    return i18n.t("environments:form.nameTaken");
  }
  if (problem === "form_out_of_date") {
    return i18n.t("environments:form.applicationsChanged");
  }
  return repositoryRefusal(error);
}

/**
 * One of the four environments of a project and what it deploys of each application, changed on
 * one page: its name (its identifier is fixed, it is in the addresses), an address for each
 * application, the key its APIs share (ADR 0022), tested before it is saved. Saving tests what was
 * not; a failed test asks before saving anyway (decision 7 of the plan). The key is never shown
 * again: once saved, its field is emptied. What it is (Local, Dev) comes with the project.
 */
export function EnvironmentForm({
  project,
  environment,
}: {
  project: Project;
  environment: Environment;
}) {
  const { t } = useTranslation(["environments", "common", "projects", "application"]);
  const queryClient = useQueryClient();
  const { here, stays } = useStaysOn();
  const id = useId();
  const [name, setName] = useState(environment.name);
  const [look, setLook] = useState({ icon: environment.icon, color: environment.color });
  const [branch, setBranch] = useState(environment.branch ?? "");
  // The branches the repository has: a choice when they are known, a free field otherwise (no
  // repository yet, or it cannot be read).
  const repository = useGetRepository(project.id);
  const knownBranches = repository.data?.workspace?.branches.map((each) => each.name) ?? [];
  const [protectedBranch, setProtectedBranch] = useState(environment.protected);
  // Dev (ADR 0020): the executor deploys it; its addresses and keys are the tool's own.
  const byTool = environment.deployedByTool;
  // Local (ADR 0020): the browser reads it on this machine, with a key it keeps; the server of the
  // tool never reaches it.
  const byBrowser = environment.readByBrowser;
  const kind = kindOf(environment);
  const [drafts, setDrafts] = useState(() => draftsOf(project, environment));
  const [keyDraft, setKeyDraft] = useState<KeyDraft>(emptyKey);
  const [variables, setVariables] = useState(emptyVariables);
  const [errors, setErrors] = useState<Errors>({});
  const [attempt, setAttempt] = useState(0);
  const [failure, setFailure] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [sending, setSending] = useState(false);
  const canWrite = useCanWrite();
  const isAdmin = useIsAdmin();
  // What only an admin changes of Production (ADR 0039): its addresses and its key.
  const frozen = !isAdmin && environment.slug === "production";
  // The branch a protected environment holds is part of its protection.
  const frozenBranch = !isAdmin && environment.protected;
  const [removing, setRemoving] = useState<string>();
  const locked = sending || !canWrite;
  const [failures, setFailures] =
    useState<{ application: DeploymentApplication; text: string }[]>();
  const tests = useConnectionTests();
  const form = useRef<HTMLFormElement>(null);

  // Refused, the first field that says why takes the focus.
  useEffect(() => {
    if (attempt > 0) {
      form.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus();
    }
  }, [attempt]);

  const where = name.trim() || t("form.thisEnvironment");
  const stored = { projectId: project.id, environmentId: environment.id };
  const keptOf = (applicationId: string): KeptDeployment | undefined =>
    environment.deployments.find((deployment) => deployment.applicationId === applicationId);
  const draftOf = (applicationId: string) => drafts[applicationId] ?? emptyDeployment();
  // What the tool tests and reads: one not connected (ADR 0033) has only its address said.
  const deployed = byTool
    ? []
    : project.applications.filter((application) => reached(draftOf(application.id)));
  // The key the tool keeps for the environment, said by each address it goes to.
  const sealedAt =
    environment.deployments.find((deployment) => deployment.keySetAt !== null)?.keySetAt ?? null;
  const apis = deployed.filter((application) => servesAdmin(application));
  const keyMissing = (application: DeploymentApplication & { id: string }) =>
    waitsForKey(application, draftOf(application.id), keptOf(application.id), keyDraft);
  // An API at an address the kept key does not go to: the key is asked again.
  const moved =
    sealedAt !== null &&
    apis.some(
      (application) => draftOf(application.id).url.trim() !== "" && keyMissing(application),
    );
  const takesKey = !byTool && !byBrowser && project.applications.some((app) => servesAdmin(app));

  const body = () => ({
    name,
    icon: look.icon,
    color: look.color,
    branch: branch.trim() === "" ? null : branch.trim(),
    protected: protectedBranch,
    ...(takesKey && keyDraft.key.trim() !== "" ? { key: keyDraft.key } : {}),
    deployments: (byTool ? [] : project.applications).map((application) =>
      deploymentInput(application.id, draftOf(application.id)),
    ),
    ...(byTool ? { variables: variablesChange(variables)?.variables } : {}),
  });

  const check = () => {
    const parsed = saveEnvironmentSchema.safeParse(body());
    // A deployment is named by its application, as its fields are.
    const found: Errors = parsed.success
      ? {}
      : fieldErrors(parsed.error.issues, ([first, index, field]) => {
          if (first === "deployments" && typeof index === "number") {
            return `${project.applications[index]?.id}.${String(field)}`;
          }
          // `variables.set.<n>.value`: the field the value was typed in.
          if (first === "variables" && typeof field === "number") {
            return variablesChange(variables)?.fields[field] ?? "variables";
          }
          return String(first);
        });
    // The key is the server's to require; said here first, by its field. Local has none: the
    // browser keeps it.
    for (const application of takesKey ? apis : []) {
      const missing = missingKey(
        application,
        draftOf(application.id),
        keptOf(application.id),
        keyDraft,
        sealedAt !== null,
      );
      if (missing !== undefined) {
        found.key ??= missing;
      }
    }
    setErrors(found);
    setAttempt((count) => count + 1);
    return Object.keys(found).length === 0;
  };

  /** Sends the environment, asked from the page at `from`. */
  const send = async (from: string) => {
    setSending(true);
    setFailure(undefined);
    try {
      const result = await saveEnvironment(
        project.id,
        environment.id,
        saveEnvironmentSchema.parse(body()),
      );
      // Its pages read it from the list: in it at once, from the answer.
      queryClient.setQueryData<Projects>(
        getListProjectsQueryKey(),
        (list) =>
          list && {
            projects: list.projects.map((candidate) =>
              candidate.id === project.id
                ? {
                    ...candidate,
                    environments: candidate.environments.map((other) =>
                      other.id === result.id ? result : other,
                    ),
                  }
                : candidate,
            ),
          },
      );
      void queryClient.invalidateQueries({ queryKey: getListProjectsQueryKey() });
      // The bar said what the old settings answered until the next read.
      void queryClient.invalidateQueries({
        queryKey: getReadEnvironmentHealthQueryKey(project.id, environment.id),
      });
      // The pages that name a variable with no value read it again when they are opened.
      void queryClient.invalidateQueries({
        queryKey: getReadEnvironmentVariablesQueryKey(project.id, environment.id),
      });
      if (!stays(from)) {
        // Left meanwhile: saved all the same, and the viewer stays where they went.
        return;
      }
      if (byTool) {
        void queryClient.invalidateQueries({
          queryKey: getReadDevVariablesQueryKey(project.id, environment.id),
        });
      }
      // The values are not shown again, and the key is sealed: fields empty, the kept ones said.
      setVariables(emptyVariables());
      setDrafts(draftsOf(project, result));
      setKeyDraft(emptyKey());
      setSaved(true);
    } catch (error) {
      setFailure(refusalOf(error));
    } finally {
      setSending(false);
    }
  };

  /** The applications this save takes away from the environment. */
  const removed = byTool
    ? []
    : project.applications.filter(
        (application) => keptOf(application.id) && !draftOf(application.id).deployed,
      );

  const sameAs = (applicationId: string) => {
    const address = (url: string) => url.trim().replace(/\/+$/, "");
    const draft = draftOf(applicationId);
    if (byTool || byBrowser || !draft.deployed || draft.url.trim() === "") return undefined;
    return project.environments.find(
      (other) =>
        other.id !== environment.id &&
        !other.deployedByTool &&
        !other.readByBrowser &&
        other.deployments.some(
          (one) => one.applicationId === applicationId && address(one.url) === address(draft.url),
        ),
    )?.name;
  };

  const save = async (confirmed = false) => {
    const from = here();
    setFailure(undefined);
    setSaved(false);
    if (!check()) {
      return;
    }
    // A protected environment asks its name before it forgets an application.
    if (!confirmed && environment.protected && removed.length > 0) {
      setRemoving(removed.map((application) => application.name).join(", "));
      return;
    }
    setSending(true);
    // What was not tested is, now; what was keeps its answer. Local is the browser's to read.
    const results = await Promise.all(
      (byBrowser ? [] : deployed).map((application) => {
        const test = tests.tests[application.id];
        return test?.status === "done"
          ? Promise.resolve(test.result)
          : tests.run(
              application.id,
              testBody(
                application,
                draftOf(application.id),
                keptOf(application.id),
                keyDraft,
                stored,
              ),
            );
      }),
    );
    setSending(false);
    if (!stays(from)) {
      // Left while it tested: nothing is saved that the viewer did not stay to see.
      return;
    }
    const failed = (byBrowser ? [] : deployed).flatMap((application, index) => {
      const result = results[index]!;
      return resultOk(result, application.slug)
        ? []
        : [{ application, text: resultText(result, application.slug) }];
    });
    if (failed.length > 0) {
      setFailures(failed);
      return;
    }
    await send(from);
  };

  const change = (applicationId: string, value: DeploymentDraft) => {
    const draft = draftOf(applicationId);
    setDrafts((all) => ({ ...all, [applicationId]: value }));
    if (retests(draft, value)) {
      tests.forget(applicationId);
    }
    setSaved(false);
  };

  const changeKey = (value: KeyDraft) => {
    setKeyDraft(value);
    // What tested the APIs with the key before is stale.
    for (const application of project.applications) {
      if (servesAdmin(application)) {
        tests.forget(application.id);
      }
    }
    setSaved(false);
  };

  const done = deployed.map((application) => tests.tests[application.id]);
  const failing = deployed.filter((application, index) => {
    const test = done[index];
    return test?.status === "done" && !resultOk(test.result, application.slug);
  }).length;
  const untested = done.filter((test) => test?.status !== "done").length;
  const summary = byTool
    ? t("form.byTool")
    : byBrowser
      ? t("form.byBrowser")
      : deployed.length === 0
        ? project.applications.some((application) => draftOf(application.id).deployed)
          ? t("form.noneConnected")
          : t("form.noneDeployed")
        : failing === 0 && untested === 0
          ? t("form.allUp")
          : t("form.testEach", {
              left: [
                failing > 0 ? t("form.failures", { count: failing }) : undefined,
                untested > 0 ? t("form.untested", { count: untested }) : undefined,
              ]
                .filter(Boolean)
                .join(", "),
            });

  return (
    <>
      <form
        ref={form}
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (!sending) {
            void save();
          }
        }}
      >
        {/* Frozen while it tests and sends, what is sent being what the viewer sees; and for a
            reader, who only reads it. */}
        <fieldset disabled={locked} className="contents">
          <section
            aria-labelledby={`${id}-name`}
            className="flex flex-col gap-4 rounded-xl border bg-card p-4"
          >
            <h2 id={`${id}-name`} className="text-base font-semibold">
              {t("form.sections.identity")}
            </h2>
            <div className="grid gap-4 @lg/page:grid-cols-[1fr_auto]">
              <Field data-invalid={errors.name !== undefined}>
                <FieldLabel htmlFor={`${id}-env-name`}>{t("common:fields.name")}</FieldLabel>
                <Input
                  id={`${id}-env-name`}
                  value={name}
                  autoComplete="off"
                  placeholder="Staging, Production…"
                  aria-invalid={errors.name !== undefined}
                  onChange={(event) => {
                    setName(event.target.value);
                    setSaved(false);
                  }}
                />
                {errors.name !== undefined && <FieldError errors={[{ message: errors.name }]} />}
              </Field>
              <div className="flex flex-col gap-1.5 @lg/page:min-w-32">
                <span className="text-sm font-medium">{t("projects:settings.slug")}</span>
                <code className="py-1.5 font-mono text-sm">{environment.slug}</code>
              </div>
            </div>
            <p className="text-sm text-muted-foreground">
              <span className="font-medium text-foreground">{kind.label}</span> {kind.text}
            </p>
          </section>

          <section
            aria-labelledby={`${id}-look`}
            className="flex flex-col gap-4 rounded-xl border bg-card p-4"
          >
            <h2 id={`${id}-look`} className="text-base font-semibold">
              {t("form.sections.appearance")}
            </h2>
            {/* Its colour is the accent of its pages: where one is, at a glance. */}
            <AppearanceFields
              of="environment"
              icon={look.icon}
              color={look.color}
              name={name}
              onChange={(value) => {
                setLook(value);
                setSaved(false);
              }}
            />
          </section>

          <section
            aria-labelledby={`${id}-branch-section`}
            className="flex flex-col gap-4 rounded-xl border bg-card p-4"
          >
            <h2 id={`${id}-branch-section`} className="text-base font-semibold">
              {t("form.sections.branch")}
            </h2>
            <div className="flex flex-col gap-5">
              <Field data-invalid={errors.branch !== undefined}>
                <FieldLabel htmlFor={`${id}-branch`}>{t("form.branch")}</FieldLabel>
                {knownBranches.length > 0 ? (
                  <BranchSelect
                    id={`${id}-branch`}
                    value={branch}
                    names={
                      branch !== "" && !knownBranches.includes(branch)
                        ? [...knownBranches, branch]
                        : knownBranches
                    }
                    project={project}
                    defaultBranch={repository.data?.workspace?.defaultBranch}
                    noneLabel={t("form.branchNone")}
                    valueLabel={
                      branch !== "" && !knownBranches.includes(branch)
                        ? t("form.branchMissing", { branch })
                        : undefined
                    }
                    disabled={locked || frozenBranch}
                    invalid={errors.branch !== undefined}
                    aria-describedby={canWrite ? `${id}-branch-description` : undefined}
                    onValueChange={(next) => {
                      setBranch(next);
                      setSaved(false);
                    }}
                  />
                ) : (
                  <Input
                    id={`${id}-branch`}
                    value={branch}
                    disabled={frozenBranch}
                    placeholder={byTool ? "dev" : "main"}
                    autoComplete="off"
                    spellCheck={false}
                    className="font-mono"
                    aria-invalid={errors.branch !== undefined}
                    aria-describedby={canWrite ? `${id}-branch-description` : undefined}
                    onChange={(event) => {
                      setBranch(event.target.value);
                      setSaved(false);
                    }}
                  />
                )}
                <WritersOnly>
                  <FieldDescription id={`${id}-branch-description`}>
                    {t("form.branchHint")}
                  </FieldDescription>
                </WritersOnly>
                {errors.branch !== undefined && (
                  <FieldError errors={[{ message: errors.branch }]} />
                )}
              </Field>
              <label
                htmlFor={`${id}-protected`}
                className="flex cursor-pointer items-center justify-between gap-4 rounded-lg border p-3"
              >
                <span className="flex min-w-0 flex-col gap-1">
                  <span id={`${id}-protected-label`} className="text-sm font-medium">
                    {t("form.protected")}
                  </span>
                  <span
                    id={`${id}-protected-description`}
                    className="text-sm text-muted-foreground"
                  >
                    {!isAdmin && environment.protected
                      ? t("form.protectedAdmin")
                      : t("form.protectedHint")}
                  </span>
                </span>
                <Switch
                  id={`${id}-protected`}
                  aria-labelledby={`${id}-protected-label`}
                  checked={protectedBranch}
                  disabled={locked || (!isAdmin && environment.protected)}
                  aria-describedby={`${id}-protected-description`}
                  onCheckedChange={(checked) => {
                    setProtectedBranch(checked);
                    setSaved(false);
                  }}
                />
              </label>
            </div>
          </section>

          {byTool && (
            <DevVariablesCard
              projectId={project.id}
              environmentId={environment.id}
              draft={variables}
              errors={errors}
              disabled={locked}
              onChange={(draft) => {
                setVariables(draft);
                setSaved(false);
              }}
            />
          )}

          {byTool && <DevReset project={project} environment={environment} />}

          <section aria-labelledby={`${id}-apps`} className="flex flex-col gap-3">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <h2 id={`${id}-apps`} className="text-base font-semibold">
                {t("common:nav.applications")}
              </h2>
              <p className="text-sm text-muted-foreground">
                {t("common:counts.application", { count: project.applications.length })}
                {!byTool &&
                  ` · ${byBrowser ? t("form.addressesLocal") : t("form.addressesIn", { where })}`}
              </p>
            </div>
            {frozen && canWrite && (
              <p className="text-sm text-muted-foreground">{t("form.productionAdmin")}</p>
            )}
            {takesKey && apis.length > 0 && (
              <div className="rounded-lg border bg-card p-4">
                <EnvironmentKeyField
                  value={keyDraft}
                  onChange={changeKey}
                  sealedAt={sealedAt}
                  moved={moved}
                  error={errors.key}
                  frozen={frozen}
                />
              </div>
            )}
            {byTool && (
              <ul className="flex flex-col gap-1.5 rounded-xl border bg-card p-4 text-sm">
                {project.applications.map((application) => {
                  const kept = keptOf(application.id);
                  return (
                    <li key={application.id} className="flex flex-wrap items-baseline gap-x-2">
                      <span className="font-medium">{application.name}</span>
                      <span className="text-muted-foreground">
                        {application.type === "web"
                          ? t("form.notDeployedByTool")
                          : kept
                            ? // Its address is one of the server of the tool (ADR 0020).
                              t("application:fromTheToolOnly")
                            : t("form.givenOnSave")}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
            {!byTool &&
              project.applications.map((application) => {
                const draft = draftOf(application.id);
                const kept = keptOf(application.id);
                return (
                  <DeploymentFields
                    key={application.id}
                    application={application}
                    environmentName={name}
                    value={draft}
                    keyMissing={!byBrowser && keyMissing(application)}
                    onChange={(value) => change(application.id, value)}
                    browser={byBrowser}
                    disabled={locked}
                    frozen={frozen}
                    sameAs={sameAs(application.id)}
                    test={tests.tests[application.id]}
                    onTest={() =>
                      void tests.run(
                        application.id,
                        testBody(application, draft, kept, keyDraft, stored),
                      )
                    }
                    errors={{ url: errors[`${application.id}.url`] }}
                  />
                );
              })}
          </section>

          {canWrite && !byTool && !byBrowser && (
            <section
              aria-labelledby={`${id}-check`}
              className="flex flex-col gap-3 rounded-xl border bg-card p-4"
            >
              <h2 id={`${id}-check`} className="text-base font-semibold">
                {t("form.check")}
              </h2>
              <ul className="flex flex-col gap-1.5 text-sm pointer-coarse:gap-6">
                {project.applications.map((application) => {
                  const draft = draftOf(application.id);
                  const test = tests.tests[application.id];
                  const text = !draft.deployed
                    ? t("form.notDeployed")
                    : !draft.connected
                      ? t("form.notConnected")
                      : test === undefined
                        ? t("form.toTest")
                        : test.status === "testing"
                          ? t("form.testing")
                          : resultShort(test.result, application.slug);
                  return (
                    <li key={application.id} className="flex flex-wrap items-baseline gap-x-2">
                      <Link
                        to="."
                        hash={application.slug}
                        className={cn("hit-area font-medium", textLink)}
                      >
                        {application.name}
                      </Link>
                      <span
                        className={cn(
                          test?.status === "done" &&
                            reached(draft) &&
                            (resultOk(test.result, application.slug)
                              ? "text-status-completed"
                              : "text-destructive"),
                          (test?.status !== "done" || !reached(draft)) && "text-muted-foreground",
                        )}
                      >
                        {text}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </fieldset>

        <FormError message={failure} />
        <WritersOnly>
          {/* On a phone, what the tests say comes first, on its own line, then the two buttons. */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <Link
              {...overviewLink({ project: project.slug, environment: environment.slug })}
              className={buttonVariants({ variant: "ghost" })}
            >
              {t("common:actions.cancel")}
            </Link>
            <p
              role="status"
              className="order-first basis-full text-sm text-muted-foreground @lg/page:order-none @lg/page:ml-auto @lg/page:basis-auto"
            >
              {sending ? t("form.testingConnections") : saved ? t("common:saved") : summary}
            </p>
            <Button type="submit" disabled={sending} className="ml-auto @lg/page:ml-0">
              {t("common:actions.save")}
            </Button>
          </div>
        </WritersOnly>
      </form>

      <TypedConfirmation
        open={removing !== undefined}
        onClose={() => setRemoving(undefined)}
        title={t("removal.title", { names: removing, where: environment.name })}
        name={environment.name}
        risk="warning"
        lostTitle={t("removal.changes")}
        lost={t("removal.lost", { count: removed.length, where: environment.name })}
        kept={t("removal.kept", { count: removed.length })}
        action={t("removal.confirm", { where: environment.name })}
        onConfirm={() => {
          void save(true);
        }}
      />

      <DialogShell
        alert
        open={failures !== undefined}
        onOpenChange={(open) => {
          if (!open) {
            setFailures(undefined);
          }
        }}
        className="max-w-[27.5rem] p-5"
      >
        <div className="flex flex-col gap-4">
          <ConfirmHeading title={t("form.saveAnywayTitle")} risk="warning" />
          <Consequences>
            <Consequence
              tone="warning"
              title={t("form.unexpected", { count: failures?.length ?? 0 })}
            >
              {(failures ?? []).map(({ application, text }) => (
                <Trans
                  key={application.slug}
                  t={t}
                  i18nKey="form.failureOf"
                  values={{ name: application.name, text }}
                  components={{ name: <span className="font-medium" /> }}
                />
              ))}
            </Consequence>
            <Consequence tone="note">
              {t("form.savedAllTheSame", { count: failures?.length ?? 0 })}
            </Consequence>
          </Consequences>
          <ConfirmActions>
            <Dialog.Close render={<Button variant="ghost" />}>{t("form.backToForm")}</Dialog.Close>
            <Button
              onClick={() => {
                setFailures(undefined);
                void send(here());
              }}
            >
              {t("form.saveAnyway")}
            </Button>
          </ConfirmActions>
        </div>
      </DialogShell>
    </>
  );
}
