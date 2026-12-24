import type { z } from "zod";

/**
 * The SDK of an extension (ADR 0051). An extension is a TypeScript package laid out as its author
 * likes: `extension.ts` at its root says what it is, and each contribution lives in a file found by
 * its suffix (`*.route.ts`, `*.provider.ts`, `*.node.ts`, `*.table.ts`, `*.hook.ts`), exporting by default what
 * one of the `define…()` below returns. Every other file is free code. The functions only give
 * their argument a type and a mark: the tool never runs them to install, it reads the plan that
 * `neithly-studio extension build` writes from them; the application runs them once installed.
 */

/** The value of a setting that changes the plan, or of a variable. */
export type SettingValue = boolean | string | number;
export type Settings = Record<string, SettingValue>;

/** A text in each language of the console. */
export type Label = { en: string; fr: string };

// ----- The extension -----

export type SettingDefinition =
  | { type: "boolean"; default?: boolean; label?: Label }
  | { type: "choice"; options: readonly string[]; default?: string; label?: Label }
  | { type: "string"; env: string; default?: string; label?: Label }
  | { type: "number"; env: string; default?: number; label?: Label }
  | { type: "secret"; env: string; generate?: number; label?: Label };

/** The settings asked at install, by kind. */
export const setting = {
  boolean: (options: { default?: boolean; label?: Label } = {}) =>
    ({ type: "boolean", ...options }) as const,
  choice: <const O extends readonly [string, ...string[]]>(
    options: O,
    more: { default?: O[number]; label?: Label } = {},
  ) => ({ type: "choice", options, ...more }) as const,
  string: (options: { env: string; default?: string; label?: Label }) =>
    ({ type: "string", ...options }) as const,
  number: (options: { env: string; default?: number; label?: Label }) =>
    ({ type: "number", ...options }) as const,
  secret: (options: { env: string; generate?: number; label?: Label }) =>
    ({ type: "secret", ...options }) as const,
};

/** The value a setting has once installed. */
export type ValueOf<D> = D extends { type: "boolean" }
  ? boolean
  : D extends { type: "choice"; options: readonly (infer O)[] }
    ? O
    : D extends { type: "number" }
      ? number
      : string;
export type SettingsOf<D extends Record<string, SettingDefinition>> = {
  [K in keyof D]: ValueOf<D[K]>;
};

/** What a condition of `include` or `exclude` is asked about. */
export type ConditionContext<S> = { settings: S; target: string };
export type Condition<S> = (context: ConditionContext<S>) => boolean;

/** A condition true for the applications of one kind: files of that framework only. */
export const target =
  (kind: string): Condition<unknown> =>
  (context) =>
    context.target === kind;

export type ExtensionDefinition<D extends Record<string, SettingDefinition>> = {
  /** `owner/name`, the owner of its GitHub repository. */
  id: string;
  name: string;
  version: string;
  description?: string;
  targets?: readonly string[];
  settings?: D;
  /** Patterns of paths copied only when their condition holds. */
  include?: Record<string, Condition<SettingsOf<D>>>;
  /** Patterns of paths never copied: tests, fixtures. */
  exclude?: readonly string[];
  [presentation: string]: unknown;
};

export function defineExtension<const D extends Record<string, SettingDefinition> = {}>(
  definition: ExtensionDefinition<D>,
) {
  return { kind: "extension" as const, ...definition };
}

// ----- Routes -----

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/**
 * Who may call a route: anyone, a caller with the key of the application (`x-api-key`, as
 * `API_KEY`), a user an auth provider recognises, or a user with a role.
 */
export type Access = "public" | "key" | "user" | { role: string };

/** Requests per window, by caller address. */
export type RateLimit = { requests: number; seconds: number };

/** A user, as an auth provider recognises one. */
export type AuthUser = { id: string; roles?: readonly string[]; [more: string]: unknown };

/** The request, as a route, a provider or a middleware sees it, whatever the framework. */
export type ExtensionRequest = {
  method: string;
  path: string;
  headers: Record<string, string | undefined>;
  /** The address of the caller. */
  ip: string | undefined;
};

/** What every handler is given beside its input. */
export type ExtensionContext = {
  /** The variables the extension declares, read at start. */
  env: Record<string, string | undefined>;
  settings: Settings;
  /** What the application lends its extensions, such as `db`. */
  services: Record<string, unknown>;
  /**
   * What another extension lends (`api.services@1`), by its folder key (`neithly-com--profiles`).
   * Only an extension this one declares in `requires` or `integrates` (and that is installed) is
   * readable: any other gives undefined, "not installed". One that is installed and failed to build
   * throws, so that whoever decides on a right refuses instead of reading it as absent.
   */
  use: (extension: string) => unknown;
  /**
   * The person signed in on the route that started the workflow this node is called from: their id
   * and their role as the sign-in module said it (the role of the core is read again by id, never
   * taken from here). Read only. Undefined in an event, a schedule, a `launch`, a run resumed after a
   * pause, and outside a workflow: a node that acts for a person refuses without it.
   */
  caller?: { id: string; role: string | null } | undefined;
};

export type RouteInput = {
  body?: z.ZodType;
  query?: z.ZodType;
  params?: z.ZodType;
  headers?: z.ZodType;
};

type Parsed<I extends RouteInput, K extends keyof RouteInput> = I[K] extends z.ZodType
  ? z.output<I[K]>
  : undefined;

export type RouteContext<I extends RouteInput> = ExtensionContext & {
  body: Parsed<I, "body">;
  query: Parsed<I, "query">;
  params: Parsed<I, "params">;
  headers: Parsed<I, "headers">;
  request: ExtensionRequest;
  /** The user the auth providers recognise, or null. */
  user: AuthUser | null;
};

export type RouteResult = { status: number; body?: unknown; headers?: Record<string, string> };

/**
 * A middleware: runs before the handler, and either answers itself or lets the next one run.
 */
export type Middleware = (
  context: RouteContext<RouteInput>,
  next: () => Promise<RouteResult>,
) => Promise<RouteResult> | RouteResult;

export type RouteDefinition<I extends RouteInput> = {
  method: HttpMethod;
  path: `/${string}`;
  /** One line, shown in the OpenAPI document and the console. */
  summary?: string;
  access: Access;
  input?: I;
  /** The body of each answer, by HTTP status: documentation, and the type of `handle`. */
  output?: Record<number, z.ZodType>;
  rateLimit?: RateLimit;
  /** Mounted only when it says so, from the settings: a route of an option. */
  enabled?: (settings: Settings) => boolean;
  middleware?: readonly Middleware[];
  handle: (context: RouteContext<I>) => Promise<RouteResult> | RouteResult;
};

export type ExtensionRoute = RouteDefinition<RouteInput> & { kind: "route" };

export function defineRoute<const I extends RouteInput = {}>(
  definition: RouteDefinition<I>,
): ExtensionRoute {
  return { kind: "route", ...(definition as unknown as RouteDefinition<RouteInput>) };
}

// ----- Providers -----

/**
 * A provider of a kind the application knows. `auth` is the first: it tells who calls, or null
 * when the request is not for it. Others (mail, storage) will come the same way.
 */
export type AuthProviderDefinition = {
  kind: "auth";
  name: string;
  authenticate: (
    request: ExtensionRequest,
    context: ExtensionContext,
  ) => Promise<AuthUser | null> | AuthUser | null;
};
/**
 * The provider of roles (hook point `api.roles@1`, ADR 0092): the Permissions core says which role
 * a person has. The application asks it at each call; `null` is no role, which opens nothing.
 */
export type RolesProviderDefinition = {
  kind: "roles";
  name: string;
  roleOf: (userId: string, context: ExtensionContext) => Promise<string | null> | string | null;
  /**
   * The role of a person as a stable reference: its id (what the rules of the other extensions
   * name) and whether it passes every rule on data (the Admin of the application). Null when the
   * person has none. For extensions that decide on rights, never for a screen.
   */
  roleRefOf?: (
    userId: string,
    context: ExtensionContext,
  ) => Promise<{ id: string; bypass: boolean } | null> | { id: string; bypass: boolean } | null;
  /**
   * Gives a person a role by its name, or takes it away with null (the person then has the default
   * role). Throws, with a sentence for the admin, when the role does not exist. The application
   * calls it from the admin API of the tool (revision 26), never from a route a person reaches.
   */
  setRole?: (
    userId: string,
    role: string | null,
    context: ExtensionContext,
  ) => Promise<void> | void;
};
/**
 * What an extension lends to the others at runtime, under its `name` in the services of the
 * application (`profiles`, `scope`): the functions the other extensions and the code of the project
 * call. Made once, when the services are first read, from the services of the app (`context.services`).
 * It lends nothing the extension would not give to a route: a service reads and decides, it never
 * opens a right by itself.
 */
export type ServiceProviderDefinition = {
  kind: "service";
  name: string;
  /** Lent under the folder key of the extension, whatever the `name`. */
  build: (context: ExtensionContext) => Record<string, unknown>;
};
export type ProviderDefinition =
  | AuthProviderDefinition
  | RolesProviderDefinition
  | ServiceProviderDefinition;
export type ExtensionProvider = ProviderDefinition & { contribution: "provider" };

export function defineProvider(definition: ProviderDefinition): ExtensionProvider {
  return { contribution: "provider", ...definition };
}

// ----- Nodes of the visual editor -----

export type NodeDefinition<I extends z.ZodType, O extends z.ZodType> = {
  name: Label;
  description?: Label;
  category: string;
  icon?: string;
  input: I;
  /** How the form of its step names the fields of its input: by their own names without it. */
  fields?: { [Field in keyof z.input<NoInfer<I>>]?: { label: Label } };
  output?: O;
  run: (input: z.output<I>, context: ExtensionContext) => Promise<z.input<O>> | z.input<O>;
};

/** A node as the application lists it, whatever its input and output: its schema checks the input. */
export type ExtensionNode = Omit<NodeDefinition<z.ZodType, z.ZodType>, "run"> & {
  kind: "node";
  run: (input: never, context: ExtensionContext) => unknown;
};

export function defineNode<I extends z.ZodType, O extends z.ZodType = z.ZodUnknown>(
  definition: NodeDefinition<I, O>,
) {
  return { kind: "node" as const, ...definition };
}

// ----- Hooks -----

/** A NestJS module, as the `imports` of another take it. Said by its shape: this file knows no framework. */
export type NestImport =
  | (new (...injected: never[]) => object)
  | { module: new (...injected: never[]) => object };

/**
 * What plugs into a hook point of the application that no other contribution reaches (ADR 0076).
 * `at` and `order` are written as strings: the tool reads them without running the file.
 */
export type HookDefinition = {
  /** Among the extensions at the same point: before or after the others, else by their keys. */
  order?: "first" | "last";
} & (
  | {
      /** A NestJS module the application imports: its guards, interceptors and start-up code come with it. */
      at: "nestjs.imports@1";
      module: NestImport;
    }
  | {
      /**
       * Called before each request, to a route of the application or of an extension: what it gives
       * answers in place of the route, nothing lets the request go on. The admin API and `/health`
       * never go through it.
       */
      at: "api.request@1";
      run: (
        request: ExtensionRequest,
        context: ExtensionContext,
      ) => Promise<RouteResult | void> | RouteResult | void;
    }
  | {
      /**
       * Called when the application makes a person (the first call after a sign-in, or again after
       * their row was deleted), before that call goes on: the place to clear what the extension kept
       * under that id, a role, a profile, a group, so a person made again never takes it back. If a
       * hook throws, the person is not made and the call fails; the next call tries again.
       */
      at: "api.person-created@1";
      run: (person: CreatedPerson, context: ExtensionContext) => Promise<void> | void;
    }
  | {
      /**
       * Called by the simulation of Dev (`POST /admin/v1/simulate/<extension>`, ADR 0090) to tell what
       * a role, some profiles and maybe one person could do: the place to run the extension's own
       * `can()`. It reads, never writes; what it returns is cut by the closed schema of the answer
       * (numbers and the words of the list), and `input.signal` stops it after 8 s.
       */
      at: "api.simulation@1";
      run: (input: SimulationRequest, context: ExtensionContext) => Promise<unknown> | unknown;
    }
);

/** Who the simulation asks about: a role and some profiles of the rules, and, when known, one person. */
export type SimulationRequest = {
  role: string;
  profiles: string[];
  person?: string | undefined;
  signal: AbortSignal;
};

/** The person the application has just made: who the sign-in said they are. */
export type CreatedPerson = { id: string; provider: string; name: string | null };
export type ExtensionHook = HookDefinition & { kind: "hook" };

export function defineHook(definition: HookDefinition): ExtensionHook {
  return { kind: "hook", ...definition };
}

// ----- Checks -----

/** What a check says is wrong: the file, where in it, and a sentence. */
export type CheckProblem = { file: string; path?: string; message: string };

/** The project a check reads, from its root: it reads, it never writes. */
export type CheckProject = {
  /** The text of a file by its path from the root of the project, `undefined` when there is none. */
  read(path: string): Promise<string | undefined>;
  /** The paths of the files whose path starts with `prefix`, in order. */
  list(prefix: string): Promise<string[]>;
};

export type CheckDefinition = {
  /** Says what it checks, for the log of the executor. */
  name: string;
  run(project: CheckProject): CheckProblem[] | Promise<CheckProblem[]>;
};
export type ExtensionCheck = CheckDefinition & { kind: "check" };

/**
 * A check of the rules the extension keeps in the project (`*.check.ts`). The tool never runs it:
 * the executor does, with the code of the project and a time limit, and the problems it returns are
 * shown with the others of the project (ADR 0092).
 */
export function defineCheck(definition: CheckDefinition): ExtensionCheck {
  return { kind: "check", ...definition };
}

// ----- Tables -----

/**
 * A table of the extension: a Drizzle table, its name starting with the prefix of the extension
 * (`basic_auth_users`). Given back as it is, so that it is used as any table of the project.
 */
export function defineTable<T>(table: T): T {
  return table;
}

/**
 * Marks a column private: `passwordHash: privateColumn(text().notNull())`. The console of the tool
 * hides it by default; nothing is withheld by the API. The project's own `privateColumn` of
 * `@repo/db` does the same (drizzle keeps the mark in the `config` of the builder, and its column
 * reads it there): the tool's index recognises the call by its name, from either.
 */
export function privateColumn<TBuilder extends object>(builder: TBuilder): TBuilder {
  const { config } = builder as { config?: Record<string, unknown> };
  if (config === undefined) throw new Error("privateColumn takes a column: privateColumn(text())");
  config["private"] = true;
  return builder;
}
