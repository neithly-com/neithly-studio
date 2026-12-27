import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";

import { HttpException, Inject, Injectable, Logger } from "@nestjs/common";
import { type Db, projectsTable } from "@repo/db";
import type { Account, Confirmation, RepositoryProblem } from "@repo/schemas";
import { inArray } from "drizzle-orm";

import { ProjectAccess } from "#src/accounts/project-access";
import { type SignedInRequest, signedInAccount } from "#src/accounts/signed-in.guard";
import { DB } from "#src/database";
import { messageOf } from "#src/projects/background";
import {
  type Held,
  HeldError,
  type KeyUse,
} from "#src/projects/confirmations/key-warnings.service";
import { ExecutorError } from "#src/projects/repository/executor-client";
import { missing } from "#src/refusals";

type Result = NonNullable<Confirmation["result"]>;
/** Who an action is made for: the one who asks it, or the person who authorises it. */
type By = Pick<SignedInRequest, "account">;

/** An action a key may be stopped in: made at once, or later by the person who authorises it. */
interface Action<Made> {
  /** `key` is given when the action is not the one of a person in the console. */
  act: (by: By, key?: KeyUse) => Promise<Made>;
  /** What the assistant is told of what was made. */
  resultOf: (made: Made) => Result;
}

/** A request, as it is kept until the person answers, then until the assistant read the answer. */
interface Kept {
  id: string;
  projectId: string;
  accountId: string;
  keyName: string;
  held: Held;
  askedAt: number;
  expiresAt: number;
  state: Confirmation["state"];
  result?: Result;
  failure?: Confirmation["failure"];
  run: (by: By, key: KeyUse) => Promise<Result>;
}

/** Long enough to be seen, short enough for the person to remember what they asked. */
const WAITS_MS = 15 * 60_000;
/** An answer is read by the assistant for as long after. */
const READ_MS = 15 * 60_000;
/** Past these the oldest makes room, whose assistant asks again. */
const MOST = 1000;
const MOST_OF_ACCOUNT = 20;

/** What says that the code is no longer the one the person read: nothing was done. */
const CHANGED = new Set<RepositoryProblem>([
  "confirmation_stale",
  "branch_moved",
  "checks_needed",
  "draft_conflicts",
  "draft_stale",
  "not_found",
  "up_to_date",
]);

/**
 * What an API key asks of its person (ADR 0111): an action its warnings hold is kept here, shown to
 * the account of the key in the console, and made by the API once that person authorises it. The key
 * itself authorises nothing: it only reads the answer.
 *
 * In memory, as `OnceStore` is: the API is one process (ADR 0021), and after a restart the assistant
 * asks again.
 */
@Injectable()
export class Confirmations {
  private readonly logger = new Logger(Confirmations.name);
  /** In the order they were asked. */
  private readonly kept = new Map<string, Kept>();

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(ProjectAccess) private readonly access: ProjectAccess,
  ) {}

  /**
   * Makes an action: at once for a person, and for a key that nothing holds. Held, it is refused,
   * and kept for the person when the key asks it (`askConfirmation`).
   */
  async through<Made>(
    request: SignedInRequest,
    asked: {
      projectId: string;
      askConfirmation?: boolean | undefined;
      reported?: string[] | undefined;
    },
    { act, resultOf }: Action<Made>,
  ): Promise<Made> {
    if (request.viaKey !== true) return act(request);
    try {
      return await act(request, { reported: asked.reported });
    } catch (error) {
      if (!(error instanceof HeldError) || asked.askConfirmation !== true) throw error;
      const { id } = this.keep({
        projectId: asked.projectId,
        accountId: signedInAccount(request).id,
        keyName: request.keyName ?? "",
        held: error.asked,
        run: async (by, key) => resultOf(await act(by, key)),
      });
      throw new HeldError(error.asked, id);
    }
  }

  /** The requests an account has to answer, the oldest first, in the projects it still reaches. */
  async waiting(account: Account) {
    const mine = [...this.kept.values()].filter(
      (one) => one.accountId === account.id && stateOf(one) === "waiting",
    );
    // The console asks this every few seconds: nothing is read while nothing waits.
    if (mine.length === 0) return { confirmations: [] };
    const asked = [...new Set(mine.map((one) => one.projectId))];
    const there = await this.db
      .select({ id: projectsTable.id })
      .from(projectsTable)
      .where(inArray(projectsTable.id, asked));
    const reached = new Set<string>();
    for (const { id } of there) if (await this.access.reaches(account, id)) reached.add(id);
    return { confirmations: mine.filter((one) => reached.has(one.projectId)).map(shown) };
  }

  /** One request of the account: how it stands, and what came of it. */
  read(account: Account, projectId: string, id: string) {
    return shown(this.find(account, projectId, id));
  }

  /** Nothing is done. The same action asked again gets this answer, not another request. */
  refuse(account: Account, projectId: string, id: string) {
    const one = this.find(account, projectId, id);
    if (stateOf(one) === "waiting") one.state = "refused";
    return shown(one);
  }

  /**
   * Makes the action, once: a second click, or another tab, only reads how it stands. What it came
   * to is in the answer, a failure too, for the console and the assistant to say the same.
   */
  async authorize(account: Account, projectId: string, id: string) {
    const one = this.find(account, projectId, id);
    if (stateOf(one) !== "waiting") return shown(one);
    // Before anything is awaited: from here no other call may start it.
    one.state = "running";
    this.logger.log(`${one.held.action.kind} of ${projectId} authorised for an API key (${id})`);
    try {
      one.result = await one.run({ account }, { authorised: one.held });
      one.state = "done";
    } catch (error) {
      one.state = error instanceof ExecutorError && CHANGED.has(error.problem) ? "stale" : "failed";
      one.failure = failureOf(error);
      this.logger.warn(`Authorised ${id}, not done: ${messageOf(error)}`);
    }
    return shown(one);
  }

  /** Of the account and the project alone: another's is as one that does not exist. */
  private find(account: Account, projectId: string, id: string) {
    const one = this.kept.get(id);
    if (one?.accountId !== account.id || one.projectId !== projectId || ended(one)) {
      throw missing("confirmation");
    }
    return one;
  }

  /**
   * Keeps a request. The same one asked again is the one already there while it waits or is being
   * done, and once refused, for as long as it would have waited: a person who said no is not asked
   * in a loop.
   */
  private keep(asked: Pick<Kept, "projectId" | "accountId" | "keyName" | "held" | "run">) {
    for (const [id, one] of this.kept) if (ended(one)) this.kept.delete(id);
    const askedAt = Date.now();
    const all = [...this.kept.values()];
    const mine = all.filter((one) => one.accountId === asked.accountId);
    const same = mine.find(
      (one) =>
        one.projectId === asked.projectId &&
        (one.state === "running" || one.expiresAt > askedAt) &&
        ["waiting", "running", "refused"].includes(one.state) &&
        isDeepStrictEqual(one.held, asked.held),
    );
    if (same) return same;
    if (mine.length >= MOST_OF_ACCOUNT) this.makeRoom(mine);
    if (this.kept.size >= MOST) this.makeRoom(all);
    const one: Kept = {
      ...asked,
      id: randomUUID(),
      askedAt,
      expiresAt: askedAt + WAITS_MS,
      state: "waiting",
    };
    this.kept.set(one.id, one);
    return one;
  }

  /** The oldest goes, answered ones first, never one being done. */
  private makeRoom(among: Kept[]) {
    const oldest =
      among.find((one) => !["waiting", "running"].includes(stateOf(one))) ??
      among.find((one) => one.state !== "running");
    if (oldest) this.kept.delete(oldest.id);
  }
}

const stateOf = (one: Kept) =>
  one.state === "waiting" && one.expiresAt <= Date.now() ? "expired" : one.state;

/** Nobody has a reason to read it any more. */
const ended = (one: Kept) => one.state !== "running" && one.expiresAt + READ_MS <= Date.now();

/** What the console and the assistant see of a request: not its drafts, nor how it is made. */
function shown(one: Kept): Confirmation {
  return {
    id: one.id,
    projectId: one.projectId,
    keyName: one.keyName,
    action: one.held.action,
    warnings: one.held.warnings,
    askedAt: new Date(one.askedAt).toISOString(),
    expiresAt: new Date(one.expiresAt).toISOString(),
    state: stateOf(one),
    ...(one.result && { result: one.result }),
    ...(one.failure && { failure: one.failure }),
  };
}

/** A refusal in its own words; anything else is in the log, and says nothing of the tool here. */
function failureOf(error: unknown) {
  if (error instanceof ExecutorError) return { problem: error.problem, message: error.message };
  if (error instanceof HttpException) {
    const body: unknown = error.getResponse();
    const coded = typeof body === "object" && body !== null && "problem" in body;
    return {
      problem: coded && typeof body.problem === "string" ? body.problem : "invalid",
      message: error.message,
    };
  }
  return { problem: "unexpected", message: "Something failed in the tool: its log says what" };
}
