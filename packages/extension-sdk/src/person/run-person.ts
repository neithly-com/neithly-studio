import { contextOf, type InstalledExtension } from "../extension/installed";
import type { Label } from "../extension/label";
import type { ShownPerson } from "../hook/define-hook";
import { hooksAt } from "../hook/run-hooks";
import { RouteError } from "../route/error";
import type { ActionResult } from "./action";
import { MAX_COPY, MAX_DETAIL, MAX_STATUS, shown } from "./texts";

/** What an extension says of a person, and what it can do for them. */
export type PersonExtension = {
  /** Its key in the project. */
  extension: string;
  status: Label | null;
  detail: Label | null;
  /** Its status could not be read: the reason is in the log of the application. */
  failed: boolean;
  actions: { key: string; name: Label; allows: readonly Label[]; keeps: readonly Label[] }[];
};

/** What is shown once an action is done. */
export type ActionDone = { status: Label | null; detail: Label | null; copy: string | null };

/** What its author refused, by `throw error(409, "This account is blocked")`. */
export type ActionRefused = { refused: string };

/** How long the status of one extension is waited for: the others are shown without it. */
export const STATUS_TIMEOUT_MS = 3000;

const orNone = (text: ActionResult["detail"], most: number) =>
  text === undefined ? null : shown(text, most);

async function within<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`No answer after ${ms} ms`)), ms);
  });
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The extensions that know something of a person or can act for them, by key (`api.person-status@1`,
 * `api.person-action@1`). One that fails says so and hides no other. `log` gets why.
 */
export async function extensionsOf(
  person: ShownPerson,
  extensions: readonly InstalledExtension[],
  services: Record<string, unknown>,
  log: (message: string, error: unknown) => void,
  { environment = process.env, timeoutMs = STATUS_TIMEOUT_MS } = {},
): Promise<PersonExtension[]> {
  const said = extensions.map(async (extension): Promise<PersonExtension[]> => {
    const [statusHook] = hooksAt([extension], "api.person-status@1");
    const actions = hooksAt([extension], "api.person-action@1").map(({ hook }) => ({
      key: hook.key,
      name: hook.name,
      allows: hook.allows,
      keeps: hook.keeps,
    }));
    if (!statusHook && actions.length === 0) return [];
    const line = { extension: extension.slug, status: null, detail: null, failed: false, actions };
    if (!statusHook) return [line];
    try {
      const context = contextOf(extension, services, environment);
      const status = await within(
        Promise.resolve().then(() => statusHook.hook.run(person, context)),
        timeoutMs,
      );
      if (!status) return [line];
      return [
        {
          ...line,
          status: shown(status.status, MAX_STATUS),
          detail: orNone(status.detail, MAX_DETAIL),
        },
      ];
    } catch (error) {
      log(`The status of a person by ${extension.slug} failed`, error);
      return [{ ...line, failed: true }];
    }
  });
  return (await Promise.all(said))
    .flat()
    .sort((a, b) => (a.extension < b.extension ? -1 : a.extension > b.extension ? 1 : 0));
}

/**
 * Runs an action of an extension on a person: `undefined` when no extension has it, or nobody has
 * that id. What its code throws goes to the caller, but for what `error(…)` makes: a refusal, whose
 * sentence is for the person who asked.
 */
export async function actOn(
  id: string,
  { extension: slug, action: key }: { extension: string; action: string },
  extensions: readonly InstalledExtension[],
  services: Record<string, unknown>,
  environment: Record<string, string | undefined> = process.env,
): Promise<ActionDone | ActionRefused | undefined> {
  const found = hooksAt(extensions, "api.person-action@1").find(
    ({ extension, hook }) => extension.slug === slug && hook.key === key,
  );
  if (!found) return undefined;
  let done;
  try {
    done = await found.hook.run(id, contextOf(found.extension, services, environment));
  } catch (error) {
    if (error instanceof RouteError) return { refused: error.message.slice(0, MAX_DETAIL) };
    throw error;
  }
  if (!done) return undefined;
  const { status, detail, copy } = done.result;
  // Never cut: a link that lost its end looks right and opens nothing.
  if (copy !== undefined && copy.length > MAX_COPY) {
    throw new Error(`${slug} gave more than ${MAX_COPY} characters to copy`);
  }
  return {
    status: orNone(status, MAX_STATUS),
    detail: orNone(detail, MAX_DETAIL),
    copy: copy ?? null,
  };
}
