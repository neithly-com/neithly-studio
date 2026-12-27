import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it } from "vitest";

import { getListProjectsQueryKey } from "#src/api/generated/api";
import { forgetLocal, localAnswer } from "#src/lib/local/relay";
import { createQueryClient } from "#src/query-client";
import { LOCAL, MAIN_API, meta, project, PROJECT } from "#src/test-fixtures";
import { mockApi } from "#src/testing";

const KEY = "a-local-admin-key-of-forty-characters-xx";
const ADMIN = "http://localhost:3000/admin/v1";
const PEOPLE = `/projects/${PROJECT}/environments/${LOCAL}/people`;
const LEA = { id: "lea", name: "Léa Morel" };
const TEAMS = { extension: "teams", status: null, detail: null, failed: false, actions: [] };
const DONE = { status: null, detail: null, copy: "https://shop.example/access/abc" };
const asked = { id: "lea", applicationId: MAIN_API, extension: "teams", action: "invite" };

/** What Local was sent to act on a person. */
let sent: unknown[] = [];

mockApi(
  http.get(`${ADMIN}/meta`, () =>
    HttpResponse.json({
      ...meta,
      revision: 31,
      features: [...meta.features, "actions", "people.extensions"],
      app: { id: "api" },
    }),
  ),
  http.get(`${ADMIN}/people/extensions`, ({ request }) =>
    new URL(request.url).searchParams.get("id") === "lea"
      ? HttpResponse.json({ person: LEA, extensions: [TEAMS] })
      : HttpResponse.json({ message: "No such person" }, { status: 404 }),
  ),
  http.post(`${ADMIN}/people/actions`, async ({ request }) => {
    sent.push(await request.json());
    return HttpResponse.json(DONE);
  }),
);

/** Boutique, whose Local this browser reads. */
function local({ isProtected = false } = {}) {
  createQueryClient().setQueryData(getListProjectsQueryKey(), {
    projects: [
      {
        ...project,
        environments: project.environments.map((environment) => ({
          ...environment,
          readByBrowser: environment.id === LOCAL,
          protected: isProtected,
          deployments: [
            {
              applicationId: MAIN_API,
              url: "http://localhost:3000",
              connected: true,
              keySetAt: null,
            },
          ],
        })),
      },
    ],
  });
  localStorage.setItem(`neithly-studio.local-key.${PROJECT}.${LOCAL}`, KEY);
}

const act = (body: object) =>
  localAnswer(`${PEOPLE}/actions`, { method: "POST", body: JSON.stringify(body) });

beforeEach(() => {
  sent = [];
  localStorage.clear();
  forgetLocal();
});

describe("the extensions of Local on a person, read by this browser", () => {
  it("answers as the tool does for the other environments", async () => {
    local();

    const read = await localAnswer(`${PEOPLE}/extensions?id=lea`, {});
    const nobody = await localAnswer(`${PEOPLE}/extensions?id=nobody`, {});

    expect(await read?.json()).toEqual({
      person: LEA,
      extensions: [{ ...TEAMS, applicationId: MAIN_API }],
      unanswered: [],
      admins: [],
    });
    expect(nobody?.status).toBe(404);
  });

  it("runs an action once, what it sends checked first", async () => {
    local();

    const done = await act(asked);
    const wrong = await act({ ...asked, action: "" });

    expect(await done?.json()).toEqual(DONE);
    expect(wrong?.status).toBe(400);
    expect(sent).toEqual([{ id: "lea", extension: "teams", action: "invite" }]);
  });

  it("runs none in a protected Local, where nothing checks who asks", async () => {
    local({ isProtected: true });

    expect((await act(asked))?.status).toBe(403);
    expect(sent).toEqual([]);
  });

  it("leaves another environment to the tool", async () => {
    local();
    const [other] = project.environments.filter((environment) => environment.id !== LOCAL);

    expect(
      await localAnswer(
        `/projects/${PROJECT}/environments/${other?.id}/people/extensions?id=lea`,
        {},
      ),
    ).toBeUndefined();
  });
});
