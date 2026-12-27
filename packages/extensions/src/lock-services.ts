import type { Changes } from "./changes";
import type { Lock, LockedExtension } from "./lock";
import { messageText } from "./messages";
import type { Plan } from "./plan";
import { brokenService, broughtName, serviceName } from "./service-files";
import { broughtAsked, type ServicesFrom, unkeyedServices } from "./service-keys";
import { answerFile, answerTemplate, PROJECT_ANSWERS, SERVICES, unanswered } from "./services";

// The services of a project as its lock says them (ADR 0104), those its extensions bring included
// (ADR 0110).

/** The services the plan of the extension `key` brings, as the lock says them. */
export const broughtBy = (key: string, plan: Plan) =>
  plan.operations.flatMap((each) =>
    each.op === "service"
      ? [{ service: broughtName(key, serviceName(each.file)), file: each.file, label: each.label }]
      : [],
  );

/** What each extension brings: those of the lock, but for the one being installed. */
export const servicesIn =
  (lock: Lock, installed?: { key: string; plan: Plan }): ServicesFrom =>
  (key) =>
    (key === installed?.key
      ? broughtBy(key, installed.plan)
      : (lock.extensions[key]?.brings ?? [])
    ).map(({ service }) => service);

/** The extension that brings a service, by its key: none for one of the tool. */
export const bringerOf = (service: string) =>
  service.includes(".") ? service.slice(0, service.lastIndexOf(".")) : undefined;

/** Every service of a project: those of the tool, then those its extensions bring. */
export const servicesOf = (lock: Lock): string[] => [
  ...SERVICES,
  ...Object.keys(lock.extensions).toSorted().flatMap(servicesIn(lock)),
];

/**
 * What an install says of the services: those it brings, asks for and answers. Those of another
 * extension it asks for are read from its files, `code`, by their path in the package.
 */
export function lockedServices({
  key,
  plan,
  lock,
  previous,
  allow,
  code,
}: {
  key: string;
  plan: Plan;
  lock: Lock;
  previous: LockedExtension | undefined;
  allow: readonly string[] | undefined;
  code: readonly (readonly [path: string, text: string])[];
}) {
  const brings = broughtBy(key, plan);
  const from = servicesIn(lock, { key, plan });
  const planned = plan.operations.flatMap((each) => (each.op === "ask" ? [each.service] : []));
  const others = code.flatMap(([path, text]) => broughtAsked(path, text, key, from));
  const asks = [...new Set([...planned, ...others.toSorted()])];
  const answers = plan.operations.flatMap((each) =>
    each.op === "answer" ? [{ service: each.service, file: each.file }] : [],
  );
  const allows = asks.filter(
    (service) => allow?.includes(service) || previous?.allows?.includes(service),
  );
  return {
    ...(brings.length > 0 ? { brings } : {}),
    ...(asks.length > 0 ? { asks } : {}),
    ...(allows.length > 0 ? { allows } : {}),
    ...(answers.length > 0 ? { answers } : {}),
  };
}

/** The services an install asks for that the project has not allowed, one line each. */
export const notAllowed = (
  id: string,
  { asks = [], allows = [] }: Pick<LockedExtension, "asks" | "allows">,
  previous: LockedExtension | undefined,
) =>
  asks
    // One already refused was a choice: an update does not ask again.
    .filter((service) => !allows.includes(service) && !previous?.asks?.includes(service))
    .map((service) => messageText({ code: "serviceNotAllowed", id, service }));

/** Gives each service nobody answers to the extension `key`, one line each when it can answer it. */
export function takeServices(
  lock: Lock,
  key: string,
  name: string,
  previous: LockedExtension | undefined,
) {
  const said: string[] = [];
  for (const { service } of lock.extensions[key]?.answers ?? []) {
    if (lock.services?.[service] !== undefined) continue;
    // One that could already was left out by a choice of the project.
    if (previous?.answers?.some((before) => before.service === service)) continue;
    lock.services = { ...lock.services, [service]: key };
    said.push(messageText({ code: "serviceTaken", name, service }));
  }
  return said;
}

/** A service that is gone, or whose answerer is, or no longer answers it, has nobody. */
export function forgetAnswers(lock: Lock) {
  const known = new Set(servicesOf(lock));
  const services = Object.entries(lock.services ?? {}).filter(
    ([service, who]) =>
      known.has(service) &&
      (who === PROJECT_ANSWERS ||
        lock.extensions[who]?.answers?.some((answer) => answer.service === service)),
  );
  if (services.length > 0) lock.services = Object.fromEntries(services);
  else delete lock.services;
}

/**
 * The services no one answers since a change, one line each; those the extension `added` asks for
 * are said even when they had nobody before.
 */
export function nowUnanswered(before: ReturnType<typeof unanswered>, lock: Lock, added?: string) {
  const at = (each: { key: string; service: string; folder: string }) =>
    `${each.key} ${each.service} ${each.folder}`;
  const known = new Set(before.map(at));
  return unanswered(lock)
    .filter((each) => each.key === added || !known.has(at(each)))
    .map(({ id, service, folder }) => messageText({ code: "serviceMissing", id, service, folder }));
}

/** What a new text of a service of `extension` changes for whoever asks or answers it, if anything. */
export function serviceProblem(
  extension: { name: string; version: string },
  service: string,
  before: string,
  after: string,
) {
  const field = brokenService(before, after);
  if (field === undefined) return [];
  const said = { name: extension.name, version: extension.version, service };
  return [
    messageText(
      field === "content"
        ? { code: "serviceContent", ...said }
        : { code: "serviceField", ...said, field },
    ),
  ];
}

/** Where the code of a service an extension brings is, in the project. */
const sourceOf = (lock: Lock, service: string) => {
  const key = bringerOf(service) ?? "";
  const file = lock.extensions[key]?.brings?.find((each) => each.service === service)?.file;
  return file === undefined ? undefined : `packages/${key}/${file}`;
};

/**
 * The files where the code of the project answers a service in the application `folder`, those of an
 * extension where it is installed only: that is where its package can be imported.
 */
export const projectAnswers = (lock: Lock, folder: string) =>
  Object.entries(lock.services ?? {})
    .filter(([service, who]) => {
      const bringer = bringerOf(service);
      return (
        who === PROJECT_ANSWERS &&
        (bringer === undefined || lock.extensions[bringer]?.apps.includes(folder) === true)
      );
    })
    .map(([service]) => service)
    .sort();

/** Writes the file to fill in for each service the project answers, where it is not there yet. */
export function writeAnswers(changes: Changes, lock: Lock, folder: string) {
  // Asked of its code, a service has a file to fill in, in each application with an extension.
  if (!Object.values(lock.extensions).some((locked) => locked.apps.includes(folder))) return;
  for (const service of projectAnswers(lock, folder)) {
    const path = answerFile(folder, service);
    if (changes.get(path) !== undefined) continue;
    const source = sourceOf(lock, service);
    changes.set(path, answerTemplate(service, source === undefined ? "" : changes.get(source)));
  }
}

/**
 * A file to fill in without the hints of its fields: the service may have gained some since it was
 * written. Any other comment is of the person.
 */
const asWritten = (text: string) =>
  text.replace(/^\s*\/\/ [\w$]+: async \(\{.*\}\) => \{ … \}$/gm, "").replace(/\s+/g, " ");

/**
 * Lets go of the answers of the project to the services `locked` no longer brings: the file the tool
 * wrote goes, one the person filled in is said, since it would import what is not there any more.
 */
export function dropAnswers(
  changes: Changes,
  key: string,
  locked: LockedExtension | undefined,
  now: LockedExtension | undefined,
  /** The code of a file as the project had it. */
  before: (path: string) => string | undefined,
) {
  const kept = new Set((now?.brings ?? []).map(({ service }) => service));
  return (locked?.brings ?? [])
    .filter(({ service }) => !kept.has(service))
    .flatMap(({ service, file }) =>
      (locked?.apps ?? []).flatMap((folder) => {
        const path = answerFile(folder, service);
        const text = changes.get(path);
        if (text === undefined) return [];
        const written = answerTemplate(service, before(`packages/${key}/${file}`));
        if (asWritten(text) === asWritten(written)) {
          changes.set(path, null);
          return [];
        }
        return [messageText({ code: "serviceInUse", service, path })];
      }),
    );
}

/** The extensions that ask for a service nobody brings any more, or answer it, one line each. */
export function goneServices(lock: Lock) {
  const known = new Set(servicesOf(lock));
  return Object.values(lock.extensions).flatMap(({ id, asks = [], answers = [] }) =>
    [...new Set([...asks, ...answers.map(({ service }) => service)])]
      .filter((service) => !known.has(service))
      .map((service) => messageText({ code: "serviceGone", id, service })),
  );
}

/** The extensions whose code takes a service as the tool cannot follow, one line each. */
export function unreadServices(changes: Changes, lock: Lock) {
  const from = servicesIn(lock);
  if (!Object.values(lock.extensions).some((locked) => (locked.brings ?? []).length > 0)) return [];
  const said = Object.entries(lock.extensions).flatMap(([key, { id, files }]) =>
    files.flatMap((file) =>
      unkeyedServices(file, changes.get(`packages/${key}/${file}`) ?? "", key, from).map(
        (service) => messageText({ code: "serviceNotRead", id, service, file }),
      ),
    ),
  );
  return [...new Set(said)];
}
