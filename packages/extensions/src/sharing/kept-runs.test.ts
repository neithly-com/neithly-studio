import { describe, expect, it } from "vitest";

import { LOCK_FILE as LOCK, planRemove, readLock } from "../apply";
import { Changes } from "../changes";
import { applied, FILES, install, KEY, SDK } from "../workflows.fixture";
import { linkExtensions, sharingFiles } from "./link-extensions";
import { LINKS_FILE } from "./links";

// The old code kept for the runs under way (ADR 0097) of an extension that adapts to another.

const LINKS = `packages/${KEY}/${LINKS_FILE}`;
const KEPT = `packages/${KEY}/kept/thank.v1`;

const thank = (key: string, work = "1") =>
  `${SDK}import { optional } from "@neithly-com/sdk";
import paid from "./paid.event";
const chat = optional("#extensions/ada/chat");
export default workflow("Thank", { on: paid }, async ({ step }) => {
  if (chat) await step("${key}", () => chat.say("a", ${work}));
});
`;
const withThank = (key: string, work?: string) => ({
  ...FILES,
  "src/thank.workflow.ts": thank(key, work),
});

/** The project with `ada/chat` too, as its lock and its package say. */
function withChat(project: Record<string, string>) {
  const lock = JSON.parse(project[LOCK]!);
  const chat = { ...lock.extensions[KEY], id: "ada/chat", files: ["public.ts"] };
  for (const part of ["workflows", "keptWorkflows", "events", "integrates"]) delete chat[part];
  lock.extensions["ada--chat"] = chat;
  const next = {
    ...project,
    [LOCK]: JSON.stringify(lock),
    "packages/ada--chat/package.json": `{ "name": "@repo/ada--chat" }\n`,
    "packages/ada--chat/public.ts": "export const say = (text: string, times: number) => text;\n",
  };
  const changes = new Changes((path) => (next as Record<string, string>)[path]);
  expect(linkExtensions(changes, readLock(next[LOCK]))).toEqual([]);
  return applied(next, changes.list());
}

describe("the runs under way of an extension that adapts to another", () => {
  it("go on with a code that changes nothing around their steps", () => {
    const project = withChat(install(withThank("Say")).after);
    for (const files of [withThank("Say"), withThank("Say", "2")]) {
      const { after, problems } = install(files, project);
      expect(problems).toEqual([]);
      expect(Object.keys(after).filter((path) => path.includes("/kept/"))).toEqual([]);
    }
  });

  it("keep a code that reads the links of today, whether the other is there or not", () => {
    const { after, problems } = install(
      withThank("Tell"),
      withChat(install(withThank("Say")).after),
    );
    expect(problems).toEqual([]);
    expect(after[`${KEPT}/src/thank.workflow.ts`]).toContain(`from "../../../extension-links"`);
    expect(after[`${KEPT}/${LINKS_FILE}`]).toBeUndefined();
    expect(after[LINKS]).toContain(`from "@repo/ada--chat/public"`);

    const removed = planRemove({
      slug: "ada--chat",
      deleteTables: true,
      projectFile: (path) => after[path],
      sdkFiles: [],
    });
    expect(removed.problems).toEqual([]);
    expect(applied(after, removed.changes)[LINKS]).toContain(`"#extensions/ada/chat": undefined`);
  });

  it("keep their links when the new version no longer adapts to it", () => {
    const { after } = install(FILES, withChat(install(withThank("Say")).after));
    expect(after[LINKS]).toContain(`from "@repo/ada--chat/public"`);
    // Only what the API reads: another change must see the kept code, or it would drop the links.
    const lock = readLock(after[LOCK]);
    const read = new Set(sharingFiles(lock));
    const changes = new Changes((path) => (read.has(path) ? after[path] : undefined));
    linkExtensions(changes, lock);
    expect(changes.list()).toEqual([]);
  });
});
