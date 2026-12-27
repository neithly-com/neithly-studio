import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { setProjectServices, useListProjectServices } from "#src/api/generated/api";
import type { AddedExtension, Project, ProjectServices } from "#src/api/generated/api.schemas";
import { BranchSelect } from "#src/components/branch-select";
import { ExtensionTag } from "#src/components/extensions/extension-tag";
import { useServerMessages } from "#src/components/extensions/server-messages";
import { AllowedTag } from "#src/components/extensions/services/allowed-tag";
import { useAnswerers } from "#src/components/extensions/services/service-rows";
import { ServiceWarning } from "#src/components/extensions/services/service-warning";
import { useServiceWords } from "#src/components/extensions/services/service-words";
import type { ServiceChoices } from "#src/components/extensions/services/services-step";
import {
  useExtensionsWritten,
  WrittenDrafts,
} from "#src/components/extensions/services/written-drafts";
import { NoDraftBranch, useDraftBranch } from "#src/components/extensions/settings/draft-branch";
import { FormError } from "#src/components/form";
import { QueryState } from "#src/components/load-state";
import { repositoryRefusal } from "#src/components/repository-refusal";
import { Combobox } from "#src/components/ui/combobox";
import { useCanWrite } from "#src/lib/rights";
import { cn } from "#src/lib/utils";

type Service = ProjectServices["services"][number];

/**
 * The services the extensions of a branch ask for (ADR 0104): who answers each, once for all of
 * them, and which may use it. A choice is written at once, as drafts of the branch.
 */
export function ProjectServices({ project }: { project: Project }) {
  const { t } = useTranslation("extensions");
  const id = useId();
  const canWrite = useCanWrite();
  const { repository, names, branch, field } = useDraftBranch(project);
  const query = useListProjectServices(
    project.id,
    { branch: branch ?? "" },
    { query: { enabled: branch !== undefined } },
  );
  const onWritten = useExtensionsWritten(project);
  const { refusal } = useServerMessages();
  const [busy, setBusy] = useState(false);
  const [written, setWritten] = useState<AddedExtension>();
  const [failure, setFailure] = useState<string>();
  if (branch === undefined) return <NoDraftBranch repository={repository} names={names} />;

  const choose = async (choices: ServiceChoices) => {
    setBusy(true);
    setFailure(undefined);
    try {
      const result = await setProjectServices(project.id, { branch, ...choices });
      setWritten(result);
      await onWritten(result);
    } catch (error) {
      const reason = refusal(error, "") ?? repositoryRefusal(error as Error);
      setWritten(undefined);
      setFailure(t("services.page.notSaved", { reason }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-end justify-between gap-6 max-sm:flex-col max-sm:items-stretch">
        <p className="min-w-0 flex-1 text-sm text-muted-foreground">{t("services.page.intro")}</p>
        <label htmlFor={id} className="sr-only">
          {t("services.page.branch")}
        </label>
        <BranchSelect
          {...field}
          id={id}
          className="sm:w-52"
          value={branch}
          disabled={busy}
          onValueChange={(next) => {
            field.onValueChange(next);
            setWritten(undefined);
            setFailure(undefined);
          }}
        />
      </div>
      <QueryState
        query={query}
        loading={t("services.page.loading")}
        error={t("services.page.failed")}
      >
        {({ services }) =>
          services.length === 0 ? (
            <p className="text-sm">{t("services.page.none", { branch })}</p>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full min-w-xl table-fixed text-sm">
                  <thead className="border-b bg-muted/30 text-left text-xs text-muted-foreground">
                    <tr>
                      {(["service", "who", "askedBy"] as const).map((column) => (
                        <th
                          key={column}
                          scope="col"
                          className={cn("px-3 py-2 font-medium", column !== "askedBy" && "w-[31%]")}
                        >
                          {t(`services.page.${column}`)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {services.map((service) => (
                      <ServiceLine
                        key={service.service}
                        project={project}
                        service={service}
                        services={services}
                        canWrite={canWrite}
                        disabled={busy}
                        onChoose={choose}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
              {canWrite && (
                <p className="text-xs text-muted-foreground">{t("services.page.press")}</p>
              )}
            </div>
          )
        }
      </QueryState>
      {failure !== undefined && <FormError message={failure} />}
      <WrittenDrafts project={project} written={written} />
    </div>
  );
}

function ServiceLine({
  project,
  service: { service, brought, who, options, variables, askedBy },
  services,
  canWrite,
  disabled,
  onChoose,
}: {
  project: Project;
  service: Service;
  services: readonly Service[];
  canWrite: boolean;
  disabled: boolean;
  onChoose: (choices: ServiceChoices) => Promise<void>;
}) {
  const { t } = useTranslation("extensions");
  const answerers = useAnswerers();
  const { Icon, name, does } = useServiceWords()({ service, brought });
  const elsewhere = [
    ...new Set(askedBy.flatMap(({ allowed, unanswered }) => (allowed ? unanswered : []))),
  ];
  /** The services an extension may use, this one put on or off: the API takes them all. */
  const allowedOf = (key: string, on: boolean) =>
    services.flatMap((each) =>
      each.askedBy.some((by) => by.key === key && (each.service === service ? on : by.allowed))
        ? [each.service]
        : [],
    );
  return (
    <tr>
      <th scope="row" className="px-3 py-3 text-left font-normal">
        <span className="flex items-center gap-3">
          <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          <span className="flex min-w-0 flex-col">
            <span className="flex flex-wrap items-center gap-2 font-medium">
              {name}
              {brought && <ExtensionTag id={brought.id} />}
            </span>
            <span className="text-xs text-muted-foreground">{does}</span>
          </span>
        </span>
      </th>
      <td className="px-3 py-3">
        <span className="flex items-center gap-1">
          <span className="min-w-0 flex-1">
            <Combobox
              aria-label={t("services.answers", { service: name })}
              options={answerers(options)}
              value={who?.key ?? ""}
              disabled={disabled || !canWrite}
              onValueChange={(next) => void onChoose({ services: { [service]: next || null } })}
            />
          </span>
          {/* Kept free with no icon: the fields of all the lines have the same width. */}
          <span className="size-8 shrink-0 pointer-coarse:size-11">
            <ServiceWarning
              project={project}
              service={{ service, brought, who }}
              lacking={elsewhere}
              // Absent from an API older than this console, as the desktop's may be.
              variables={variables ?? []}
            />
          </span>
        </span>
      </td>
      <td className="px-3 py-3">
        <ul className="flex flex-wrap gap-1.5">
          {askedBy.map((by) => (
            <li key={by.key} className="flex max-w-full">
              <AllowedTag
                id={by.id}
                service={name}
                allowed={by.allowed}
                readOnly={!canWrite}
                disabled={disabled}
                onAllow={(on) => void onChoose({ allow: { [by.key]: allowedOf(by.key, on) } })}
              />
            </li>
          ))}
        </ul>
      </td>
    </tr>
  );
}
