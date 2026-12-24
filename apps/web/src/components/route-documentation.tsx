import type { CodeFlow } from "@repo/element-index";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { CodeTokens } from "#src/components/code-text";
import type { RouteEdit } from "#src/components/route-dialogs";
import { Input } from "#src/components/ui/input";
import { Textarea } from "#src/components/ui/textarea";

/** A tag that says where a part of the documentation comes from. */
function Origin({ children }: { children: string }) {
  return (
    <span className="inline-flex h-5 items-center rounded-md border px-1.5 text-[11px] font-normal text-muted-foreground">
      {children}
    </span>
  );
}

const statusColor = (status: number) =>
  status < 300 ? "text-green-600 dark:text-green-400" : "text-amber-600 dark:text-amber-400";

/**
 * What a route says of itself for its OpenAPI document (Swagger), read from the decorators of its
 * method: the summary, the description, the inputs, the responses and an example of one. Read only
 * here: it is written in the Code view.
 */
export function RouteDocumentation({
  doc,
  route,
  onEdit,
}: {
  doc: CodeFlow["doc"];
  /** The route, `GET /clients`: what an edit names. */
  route: string;
  /** Writes in the controller; none where the file cannot be written. */
  onEdit?: RouteEdit | undefined;
}) {
  const { t } = useTranslation("editor");
  const [summary, setSummary] = useState(doc?.summary ?? "");
  const [description, setDescription] = useState(doc?.description ?? "");
  const [refused, setRefused] = useState<string>();
  const save = async (next: { summary: string; description: string }) => {
    if (
      !onEdit ||
      (next.summary === (doc?.summary ?? "") && next.description === (doc?.description ?? ""))
    ) {
      return;
    }
    const why = await onEdit({
      kind: "route-doc",
      route,
      summary: next.summary,
      description: next.description,
    });
    setRefused(why);
  };
  if (!doc && !onEdit) {
    return <p className="max-w-prose p-4 text-sm text-muted-foreground">{t("flows.doc.none")}</p>;
  }
  const examples = (doc?.responses ?? []).filter((response) => response.example !== undefined);
  return (
    <div className="flex h-full min-h-0 flex-col gap-6 overflow-auto p-4" data-scroll="">
      <section className="flex flex-col gap-1.5">
        <h3 className="text-sm font-medium">{t("flows.doc.summary")}</h3>
        <Input
          value={summary}
          readOnly={!onEdit}
          placeholder={t("flows.doc.summaryPlaceholder")}
          onChange={(event) => setSummary(event.target.value)}
          onBlur={() => void save({ summary, description })}
        />
      </section>
      <section className="flex flex-col gap-1.5">
        <h3 className="text-sm font-medium">
          {t("flows.doc.description")}{" "}
          <span className="font-normal text-muted-foreground">· {t("flows.doc.markdown")}</span>
        </h3>
        <Textarea
          value={description}
          readOnly={!onEdit}
          rows={3}
          placeholder={t("flows.doc.descriptionPlaceholder")}
          onChange={(event) => setDescription(event.target.value)}
          onBlur={() => void save({ summary, description })}
        />
      </section>
      {refused !== undefined && (
        <p role="alert" className="text-sm text-destructive">
          {t("flows.doc.notSaved", { reason: refused })}
        </p>
      )}
      {doc && doc.inputs.length > 0 && (
        <section className="flex flex-col gap-1.5">
          <h3 className="flex items-center gap-2 text-sm font-medium">
            {t("flows.doc.inputs")} <Origin>{t("flows.doc.readFromCode")}</Origin>
          </h3>
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="py-1 pr-3 font-normal">{t("flows.doc.name")}</th>
                <th className="py-1 pr-3 font-normal">{t("flows.doc.where")}</th>
                <th className="py-1 font-normal">{t("flows.doc.descriptionColumn")}</th>
              </tr>
            </thead>
            <tbody>
              {doc.inputs.map((input) => (
                <tr key={`${input.in}:${input.name}`} className="border-t align-top">
                  <td className="py-1.5 pr-3 font-mono">{input.name}</td>
                  <td className="py-1.5 pr-3 text-muted-foreground">
                    {t(`flows.doc.${input.in}`)}
                    {input.required === true && ` · ${t("flows.doc.required")}`}
                  </td>
                  <td className="py-1.5">{input.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {doc && doc.responses.length > 0 && (
        <section className="flex flex-col gap-1.5">
          <h3 className="flex items-center gap-2 text-sm font-medium">
            {t("flows.doc.responses")} <Origin>{t("flows.doc.readFromCode")}</Origin>
          </h3>
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="py-1 pr-3 font-normal">{t("flows.doc.status")}</th>
                <th className="py-1 font-normal">{t("flows.doc.descriptionColumn")}</th>
              </tr>
            </thead>
            <tbody>
              {doc.responses.map((response) => (
                <tr key={response.status} className="border-t align-top">
                  <td className={`py-1.5 pr-3 font-mono ${statusColor(response.status)}`}>
                    {response.status}
                  </td>
                  <td className="py-1.5">{response.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {examples.map((response) => (
        <section key={response.status} className="flex flex-col gap-1.5">
          <h3 className="text-sm font-medium">
            {t("flows.doc.example", { status: response.status })}{" "}
            <span className="font-normal text-muted-foreground">· {t("flows.doc.json")}</span>
          </h3>
          <pre
            className="overflow-auto rounded-md border bg-muted/40 p-3 font-mono text-xs"
            data-scroll=""
          >
            <CodeTokens code={JSON.stringify(response.example, null, 2)} language="json" />
          </pre>
        </section>
      ))}
    </div>
  );
}
