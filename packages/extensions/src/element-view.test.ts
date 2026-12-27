import { describe, expect, it } from "vitest";

import { elementViews } from "./element-view";
import { planSchema } from "./plan";

const FILES: Record<string, string> = {
  "src/login.route.ts": `import { hash } from "./password";\n`,
  "src/forgot.route.ts": `import { send } from "./reset";\n`,
  "src/reset.ts": `export const send = process.env.AUTH_RESET_URL;\n`,
  "src/password.ts": `export const hash = 1;\n`,
};
const plan = planSchema.parse({
  plan: 1,
  settings: {},
  operations: [
    { op: "files", paths: Object.keys(FILES) },
    { op: "env", name: "AUTH_RESET_URL", default: "http://localhost" },
    { op: "route", method: "POST", path: "/auth/login", file: "src/login.route.ts" },
    { op: "route", method: "POST", path: "/auth/forgot", file: "src/forgot.route.ts" },
    { op: "event", file: "src/signed-in.event.ts", label: "Signed in" },
  ],
});
const read = (path: string) => FILES[path];
const FORGOT = "route:POST /auth/forgot";

describe("the elements the console shows", () => {
  it("names each element, says which are locked and why, and none is off at the start", () => {
    const views = elementViews({ plan, optional: [FORGOT], off: [], read });
    expect(views.find((view) => view.id === FORGOT)).toEqual({
      id: FORGOT,
      kind: "route",
      name: "POST /auth/forgot",
      lock: null,
      off: false,
      followedBy: [],
    });
    expect(Object.fromEntries(views.map((view) => [view.id, view.lock]))).toMatchObject({
      "route:POST /auth/login": "required",
      "event:src/signed-in.event.ts": "event",
    });
    expect(views.find((view) => view.kind === "event")?.name).toBe("Signed in");
    expect(views.some((view) => view.off)).toBe(false);
  });

  it("marks what follows an element turned off, with the element it served", () => {
    const views = elementViews({ plan, optional: [FORGOT], off: [FORGOT], read });
    expect(views.filter((view) => view.off).map((view) => [view.id, view.followedBy])).toEqual([
      ["env:AUTH_RESET_URL", [FORGOT]],
      [FORGOT, []],
      ["file:src/reset.ts", [FORGOT]],
    ]);
  });
});
