import { isDeepStrictEqual } from "node:util";

import { PERMISSIONS_FILE, PERMISSIONS_ID, SCOPE_ID } from "@repo/extensions/adopt-roles";
import { SDK_FOLDER } from "@repo/extensions/apply";
import { type Lock, LOCK_FILE, type LockedExtension } from "@repo/extensions/lock";
import { answerFile, PROJECT_ANSWERS } from "@repo/extensions/services";
import { LINKS_FILE } from "@repo/extensions/sharing";

/** What the project sets on an extension without writing in its package. */
const withoutChoices = (locked: LockedExtension | undefined) =>
  locked && { ...locked, overrides: null, baseAddress: null, allows: null };

/**
 * The files that go with a change of the extensions of a project, from its lock file before and
 * after (#1711): undefined when neither an extension nor who answers a service changed.
 */
export function filesOfChange(before: Lock, after: Lock) {
  const all = Object.keys({ ...before.extensions, ...after.extensions });
  const differs = (read: (locked: LockedExtension | undefined) => unknown) =>
    all.filter(
      (slug) => !isDeepStrictEqual(read(before.extensions[slug]), read(after.extensions[slug])),
    );
  const changed = differs((locked) => locked);
  const answered = !isDeepStrictEqual({ ...before.services }, { ...after.services });
  if (changed.length === 0 && !answered) return undefined;
  /** Those whose package is written again: code of the person in the others waits for them. */
  const written = differs(withoutChoices);
  // Who answers a service is written in every application that runs an extension.
  const apps = new Set(
    (answered ? all : changed).flatMap((slug) => [
      ...(before.extensions[slug]?.apps ?? []),
      ...(after.extensions[slug]?.apps ?? []),
    ]),
  );
  const byProject = Object.entries({ ...after.services }).flatMap(([service, who]) =>
    who === PROJECT_ANSWERS ? [service] : [],
  );
  const broughtBy = (lock: Lock) =>
    Object.values(lock.extensions).flatMap(({ brings = [] }) => brings.map((it) => it.service));
  const stillBrought = new Set(broughtBy(after));
  // The project's answer to a service no longer brought goes with it, when it was never filled in.
  const dropped = broughtBy(before).filter((service) => !stillBrought.has(service));
  const prefixes = [
    ...written.flatMap((slug) => [`packages/${slug}/`, `packages/db/src/kept/${slug}/`]),
    // The runtime the extensions run on is written with them.
    `${SDK_FOLDER}/`,
  ];
  const files = new Set([
    LOCK_FILE,
    "pnpm-workspace.yaml",
    "pnpm-lock.yaml",
    "packages/db/package.json",
    "packages/db/src/extensions.ts",
    "packages/db/src/schema.ts",
    // The others are linked again to the functions one shares.
    ...(written.length > 0
      ? all.flatMap((slug) => [`packages/${slug}/package.json`, `packages/${slug}/${LINKS_FILE}`])
      : []),
    // The rules of Permissions are written as it comes, and marked as Scope comes and goes.
    ...(written.some((slug) => {
      const id = (before.extensions[slug] ?? after.extensions[slug])?.id;
      return id === SCOPE_ID || (id === PERMISSIONS_ID && !(slug in before.extensions));
    })
      ? [PERMISSIONS_FILE]
      : []),
    ...[...apps].flatMap((app) => dropped.map((service) => answerFile(app, service))),
    ...[...apps].flatMap((app) =>
      [
        "package.json",
        ".env.example",
        "src/app.module.ts",
        "src/database.ts",
        "src/extensions.ts",
      ].map((file) => `apps/${app}/${file}`),
    ),
  ]);
  /** Written once, to be filled in: code of the project like any other from then on. */
  const answers = new Set(
    [...apps].flatMap((app) => byProject.map((service) => answerFile(app, service))),
  );
  return (path: string, isNew: boolean) =>
    files.has(path) ||
    (isNew && answers.has(path)) ||
    // Its `data/` folder is the person's, committed when they like.
    (prefixes.some((prefix) => path.startsWith(prefix)) &&
      !written.some((slug) => path.startsWith(`packages/${slug}/data/`)));
}
