/**
 * How the applications of a project call each other: over HTTP, at the
 * address the environment gives each one in `APP_URL_<ID>`, with APPS_SECRET, the secret they share,
 * in a header. It works on one server or across several, whether the application called is connected
 * to the platform or not.
 */

/** The header that carries APPS_SECRET: never logged, as no header is (`@repo/logger`). */
export const APPS_SECRET_HEADER = "x-apps-secret";

/** The variable that gives the address of an application: `billing-api` → `APP_URL_BILLING_API`. */
export function appUrlVariable(app: string) {
  return `APP_URL_${app.toUpperCase().replaceAll("-", "_")}`;
}

type Env = Record<string, string | undefined>;

/** The address of an application of the project, without a trailing slash, as its variable gives it. */
export function appUrl(app: string, env: Env = process.env) {
  const name = appUrlVariable(app);
  const value = env[name]?.trim();
  if (!value) {
    throw new Error(`${name} is not set: give the address of the application ${app}`);
  }
  if (!URL.canParse(value) || !/^https?:$/.test(new URL(value).protocol)) {
    throw new Error(`${name} is not an http(s) address`);
  }
  return value.replace(/\/+$/, "");
}

/** The headers a call to another application carries: the secret of the applications. */
export function appsHeaders(env: Env = process.env): Record<string, string> {
  const secret = env.APPS_SECRET?.trim();
  if (!secret) {
    throw new Error("APPS_SECRET is not set: the applications of the project share it");
  }
  return { [APPS_SECRET_HEADER]: secret };
}

/**
 * Calls a route of another application of the project, `path` from its address, with the secret of
 * the applications. Its answer is given as it is: a status that is no success is the caller's to
 * read. In a step, `httpRequest` of `@repo/workflow/runtime` with `appUrl` and `appsHeaders` adds the
 * idempotency key and the retries.
 */
export function callApp(app: string, path: string, init: RequestInit = {}, env: Env = process.env) {
  const headers = new Headers(init.headers);
  for (const [name, value] of Object.entries(appsHeaders(env))) headers.set(name, value);
  return fetch(`${appUrl(app, env)}${path.startsWith("/") ? path : `/${path}`}`, {
    ...init,
    headers,
  });
}
