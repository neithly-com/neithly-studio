import type { ExtensionContext } from "../extension/context";
import type { Label } from "../extension/label";
import { givenBy, type HandlerContext } from "../extension/register";
import { defineHook, type ExtensionHook } from "../hook/define-hook";
import { providerName } from "../provider/name";
import { MAX_ACTION_NAME, MAX_LINE, MAX_LINES, shown, type Text } from "./texts";

/** What the console shows of a person once an action is done. */
export type ActionResult = {
  /** A few words beside the name of the extension: « Link created, valid for 24 hours ». */
  status?: Text;
  /** What to do with it: « Send it to Ada, who chooses their password there ». */
  detail?: Text;
  /**
   * A value shown once, to copy: the link itself. The tool keeps it nowhere, neither in its activity
   * nor in its log.
   */
  copy?: string;
};

/** What an action gives the application: `undefined` when nobody has that id. */
export type PersonAction = {
  /** Its name in the address of the call, made of its text in English. */
  key: string;
  name: Label;
  allows: readonly Label[];
  keeps: readonly Label[];
  run: (id: string, context: ExtensionContext) => Promise<{ result: ActionResult } | undefined>;
};

/** Where the person of an action is read: `users.with({ … })`, said by its shape, without Drizzle. */
type People<R> = {
  /** `users` alone has it: the id of a person would name someone or something else elsewhere. */
  ofPeople: true;
  // oxlint-disable-next-line typescript/no-explicit-any -- the database of the application, typed by ./table
  find(db: any, by: { id: string }): Promise<R | undefined>;
};

export type ActionOptions<R> = {
  /** The people it acts on, from `users.with`: `row` is then a person by the names of your columns. */
  on: People<R>;
  /** What the action allows, a sentence each: the console asks to confirm under them. */
  allows?: readonly Text[];
  /** What stays as it is, a sentence each. */
  keeps?: readonly Text[];
};

const lines = (texts: readonly Text[] = []) =>
  texts.slice(0, MAX_LINES).map((text) => shown(text, MAX_LINE));

/**
 * An action on a person, given for their row by the admin API of the project (`*.action.ts`, ADR 0100):
 *
 * ```ts
 * export default action(
 *   "Create an access link",
 *   { on: people, allows: ["Whoever opens it enters the account."] },
 *   async ({ row, db }) => ({ status: "Link created", copy: await createLink(db, row.id) }),
 * );
 * ```
 *
 * It is a button of the tab « Extensions » of that row, in the console, which asks to confirm under
 * `allows` and `keeps`. The tool adds what an author cannot remove: an Admin alone runs it in a
 * protected environment, and its activity has a line. Whoever holds the admin key of the project may
 * call it too.
 */
export function action<R extends { id: string }>(
  name: Text,
  { on, allows, keeps }: ActionOptions<R>,
  handler: (
    context: HandlerContext & { row: R },
  ) => Promise<ActionResult | void> | ActionResult | void,
): ExtensionHook {
  const label = shown(name, MAX_ACTION_NAME);
  return defineHook({
    at: "api.person-action@1",
    key: providerName(typeof name === "string" ? name : name.en),
    name: label,
    allows: lines(allows),
    keeps: lines(keeps),
    async run(id, context) {
      const given = givenBy(context);
      const row = await on.find(given.db, { id });
      return row && { result: (await handler({ row, ...given })) ?? {} };
    },
  });
}
