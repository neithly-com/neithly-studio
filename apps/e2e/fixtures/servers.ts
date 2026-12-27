// Where the servers of the e2e listen. Ports of their own, so that the dev servers (API on 3000,
// fake admin API on 3002, web on 5173) keep running beside them; each one can be moved by its
// variable when the port is taken.

function port(variable: string, fallback: number) {
  const value = Number(process.env[variable] ?? fallback);
  if (!Number.isInteger(value) || value <= 0 || value > 65535) {
    throw new Error(`${variable} must be a port, not ${process.env[variable]}`);
  }
  return value;
}

export const ADMIN_PORT = port("E2E_ADMIN_PORT", 3901);
export const API_PORT = port("E2E_API_PORT", 3100);
export const WEB_PORT = port("E2E_WEB_PORT", 4173);
export const EXECUTOR_PORT = port("E2E_EXECUTOR_PORT", 3201);
export const REGISTRY_PORT = port("E2E_REGISTRY_PORT", 3902);
export const GITHUB_PORT = port("E2E_GITHUB_PORT", 3903);

// Every server by IP: `localhost` may resolve to ::1 while a server listens on 127.0.0.1, and the
// other way round. `vite preview` binds `localhost`, ::1 here: Firefox tried 127.0.0.1 first and
// waited about 2 s for Windows to refuse it, at the first page of each test.
/** The fake admin API, which every environment of the e2e points at, one mode per path. */
export const ADMIN_ORIGIN = `http://127.0.0.1:${ADMIN_PORT}`;
/** The platform API, built, with the database of the tests. */
export const API_ORIGIN = `http://127.0.0.1:${API_PORT}`;
/** The execution server of the tool, with a workspaces folder of its own. */
export const EXECUTOR_ORIGIN = `http://127.0.0.1:${EXECUTOR_PORT}`;
/** The fake npm registry the executor reads and installs from. */
export const REGISTRY_ORIGIN = `http://127.0.0.1:${REGISTRY_PORT}`;
/** The fake GitHub the API imports extensions from. */
export const GITHUB_ORIGIN = `http://127.0.0.1:${GITHUB_PORT}`;
/** The built console, served by `vite preview`, whose proxy sends /api to the API. */
export const WEB_ORIGIN = `http://127.0.0.1:${WEB_PORT}`;

/** A request the fake admin API was asked, as its journal keeps it (GET <prefix>/control/requests). */
export interface Journal {
  method: string;
  /** The path under /admin/v1, still encoded as it came. */
  path: string;
  query: Record<string, string>;
  authorized: boolean;
  /** The JSON of a write. */
  body?: unknown;
}
