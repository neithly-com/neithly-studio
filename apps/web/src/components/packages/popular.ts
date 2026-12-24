import type { ApplicationType } from "#src/api/generated/api.schemas";

/**
 * The framework npm is asked about for each kind of application: the generated API is NestJS and
 * the generated web app is React. Only this name goes to npm, never anything of the project.
 */
const FRAMEWORK = { api: "nestjs", web: "react" } as const satisfies Record<
  ApplicationType,
  string
>;

export type Framework = (typeof FRAMEWORK)[ApplicationType];

/** The frameworks of a project's applications, each once, in the order of the applications. */
export function frameworksOf(types: readonly ApplicationType[]): Framework[] {
  return [...new Set(types.map((type) => FRAMEWORK[type]))];
}
