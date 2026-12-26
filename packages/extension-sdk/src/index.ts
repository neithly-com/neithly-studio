/**
 * The SDK of an extension (ADR 0051). An extension is a TypeScript package laid out as its author
 * likes: `extension.ts` at its root says what it is, and each contribution lives in a file found by
 * its suffix (`*.route.ts`, `*.provider.ts`, `*.node.ts`, `*.table.ts`, `*.hook.ts`), exporting by default what
 * one of the `define…()` below returns. Every other file is free code. The functions only give
 * their argument a type and a mark: the tool never runs them to install, it reads the plan that
 * `neithly-studio extension build` writes from them; the application runs them once installed.
 *
 * One folder per subject; what runs them in an application is `./nestjs`.
 */
export * from "./check/define-check";
export * from "./extension/context";
export * from "./extension/define-extension";
export type * from "./extension/label";
export * from "./hook/define-hook";
export * from "./node/define-node";
export * from "./provider/define-provider";
export * from "./route/define-route";
export * from "./settings/setting";
export * from "./table/define-table";
