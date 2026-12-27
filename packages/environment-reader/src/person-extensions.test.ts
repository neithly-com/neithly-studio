import { describe, expect, it } from "vitest";

import { AdminReader, type AdminTarget } from "./admin-reader";
import { EnvironmentError, maybeMade, RelayRefusal } from "./errors";
import { actOnPerson, PERSON_ACTION_TIMEOUT_MS, readPersonExtensions } from "./person-extensions";

const SHOP = "0198f0b2-0000-7000-8000-000000000006";
const STOCK = "0198f0b2-0000-7000-8000-000000000007";
const NAMES: Record<string, string> = { [SHOP]: "Shop", [STOCK]: "Stock" };

const extension = (name: string) => ({
  extension: name,
  status: { en: "No password yet", fr: "Pas encore de mot de passe" },
  detail: null,
  failed: false,
  actions: [],
});
const LEA = { id: "lea", name: "Léa Morel" };

/** What an API of the test answers of a person, by its application; "down": it cannot be reached. */
type Answer = { extensions?: string[]; person?: false; old?: true } | "down";

/** The APIs of an environment, and what the reader told of those that failed. */
function environment(answers: Record<string, Answer>) {
  const sent: { application: string; path: string; body?: unknown; timeoutMs?: number }[] = [];
  const admin = new AdminReader({
    transport: async (target, url, write) => {
      const application = target.url.slice("http://".length);
      const answer = answers[application]!;
      if (answer === "down") throw new EnvironmentError("unreachable", `${target.url} is down`);
      const path = url.pathname.replace("/admin/v1/", "");
      if (path === "meta") {
        const features = ["explicit", "actions", ...(answer.old ? [] : ["people.extensions"])];
        return Response.json({
          api: "admin",
          version: 1,
          revision: answer.old ? 30 : 31,
          features,
          limits: { runs: 100, steps: 2000 },
          now: null,
        });
      }
      const written = write && {
        body: JSON.parse(write.body) as unknown,
        timeoutMs: write.timeoutMs,
      };
      sent.push({ application, path, ...written });
      if (path === "people/actions") {
        return Response.json({ message: "This account is blocked" }, { status: 409 });
      }
      return answer.person === false
        ? Response.json({ message: "No such person" }, { status: 404 })
        : Response.json({ person: LEA, extensions: (answer.extensions ?? []).map(extension) });
    },
  });
  const failures: string[] = [];
  const targetOf = (application: string): AdminTarget => ({
    url: `http://${application}`,
    key: "key",
  });
  const read = () =>
    readPersonExtensions({
      id: "lea",
      apis: Object.keys(answers).map((applicationId) => ({
        applicationId,
        name: NAMES[applicationId]!,
        type: "api",
      })),
      admin,
      call: (application, ask) => ask(targetOf(application)),
      failed: (name) => failures.push(name),
    });
  return { admin, failures, read, sent, targetOf };
}

describe("what the extensions of an environment know of a person", () => {
  it("asks every API, says which one runs each extension, and gives one of two APIs once", async () => {
    const { read } = environment({
      [SHOP]: { extensions: ["basic-auth"] },
      [STOCK]: { extensions: ["basic-auth", "teams"] },
    });

    const { person, extensions, unanswered } = await read();

    expect(person).toEqual(LEA);
    expect(extensions.map((each) => [each.extension, each.applicationId])).toEqual([
      ["basic-auth", SHOP],
      ["teams", STOCK],
    ]);
    expect(unanswered).toEqual([]);
  });

  it("names an API that is down beside what the others say", async () => {
    const { read, failures } = environment({ [SHOP]: "down", [STOCK]: { extensions: ["teams"] } });

    const { extensions, unanswered } = await read();

    expect(extensions.map((each) => each.extension)).toEqual(["teams"]);
    expect(unanswered).toEqual(["Shop"]);
    expect(failures).toEqual(["Shop"]);
  });

  it("says nothing of an API that predates the actions, when another has them", async () => {
    const { read } = environment({ [SHOP]: { old: true }, [STOCK]: { extensions: ["teams"] } });

    expect(await read()).toMatchObject({ unanswered: [], extensions: [{ extension: "teams" }] });
  });

  it("says that nobody has this id when the API that has the actions does not know them", async () => {
    const { read } = environment({ [SHOP]: { old: true }, [STOCK]: { person: false } });

    await expect(read()).rejects.toMatchObject({ status: 404 });
  });

  it.each<[string, Record<string, Answer>, object]>([
    ["is down", { [SHOP]: "down" }, { problem: "unreachable" }],
    ["predates the actions", { [SHOP]: { old: true } }, { problem: "outdated" }],
    ["has no such person", { [SHOP]: { person: false } }, { status: 404 }],
    ["is deployed", {}, { status: 404 }],
  ])("fails when the only API %s", async (_, answers, error) => {
    await expect(environment(answers).read()).rejects.toMatchObject(error);
  });
});

describe("an action on a person", () => {
  const asked = { id: "lea", applicationId: SHOP, extension: "basic-auth", action: "access-link" };

  it("gives the refusal of the extension with its sentence, sent once, with the time to run", async () => {
    const { admin, sent, targetOf } = environment({ [SHOP]: {} });

    await expect(actOnPerson(admin, targetOf(SHOP), asked)).rejects.toEqual(
      new RelayRefusal(409, "This account is blocked"),
    );
    const { applicationId: _, ...body } = asked;
    expect(sent).toEqual([
      { application: SHOP, path: "people/actions", body, timeoutMs: PERSON_ACTION_TIMEOUT_MS },
    ]);
  });

  it("is not sent to a project that predates it", async () => {
    const { admin, sent, targetOf } = environment({ [SHOP]: { old: true } });
    let left = false;

    await expect(
      actOnPerson(admin, targetOf(SHOP), asked, () => (left = true)),
    ).rejects.toMatchObject({ problem: "outdated" });
    expect(sent).toEqual([]);
    expect(left).toBe(false);
  });

  it("may have run when its answer is lost, never when it was refused", () => {
    expect(maybeMade(new EnvironmentError("unreachable", ""))).toBe(true);
    expect(maybeMade(new EnvironmentError("refused", ""))).toBe(false);
    expect(maybeMade(new RelayRefusal(409, ""))).toBe(false);
  });
});
