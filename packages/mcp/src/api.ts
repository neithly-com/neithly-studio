/** What the server needs to reach the tool: its address, and who it signs in as. */
export interface Credentials {
  /** The address of the API of the tool, with no trailing slash. */
  url: string;
  /** The session token of an account, as the cookie `nocode_session` holds it. */
  session?: string;
  email?: string;
  password?: string;
}

/** A call the API refused or could not answer, in a sentence for the assistant that asked. */
export class ApiError extends Error {
  /** The status the API answered, when it answered. */
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

export type Query = Record<string, string | number | undefined>;

export interface Api {
  /** Reads a route of the API. */
  get: (path: string, query?: Query) => Promise<unknown>;
  /**
   * Acts through a route of the API (ADR 0050): only the tools of the write set call it, and the
   * API refuses it to a reader.
   */
  send: (method: "POST" | "PUT" | "DELETE", path: string, body?: unknown) => Promise<unknown>;
}

const SESSION_COOKIE = "nocode_session";

/** The token a `Set-Cookie` header of the API sets for the session, if it sets one. */
function sessionOf(response: Response) {
  for (const cookie of response.headers.getSetCookie()) {
    const [pair] = cookie.split(";");
    const at = pair?.indexOf("=") ?? -1;
    if (pair && at > 0 && pair.slice(0, at).trim() === SESSION_COOKIE) {
      return pair.slice(at + 1).trim() || undefined;
    }
  }
  return undefined;
}

async function messageOf(response: Response) {
  try {
    const body = (await response.json()) as { message?: unknown };
    if (typeof body.message === "string") return body.message;
    if (Array.isArray(body.message)) return body.message.join("; ");
  } catch {
    // Not JSON: the status says enough.
  }
  return response.statusText;
}

/**
 * The API as an account sees it (ADR 0050): every call carries the session of the account, so the
 * role of the account decides what is read, as in the console. Without a session token, the server
 * signs in with the e-mail and the password, and signs in again when the API says the session
 * ended. A tool with no account yet asks nothing.
 */
export function createApi(credentials: Credentials, fetchImpl: typeof fetch = fetch): Api {
  const base = credentials.url.replace(/\/+$/, "");
  let session = credentials.session;

  async function signIn() {
    if (!(credentials.email && credentials.password)) return;
    let response: Response;
    try {
      response = await fetchImpl(`${base}/session`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: credentials.email, password: credentials.password }),
        redirect: "manual",
      });
    } catch {
      throw new ApiError(`The tool does not answer at ${base}`);
    }
    if (!response.ok) {
      throw new ApiError(
        `Signing in with NOCODE_EMAIL was refused (${response.status}): ${await messageOf(response)}`,
      );
    }
    session = sessionOf(response);
  }

  async function call(url: string, init: { method: string; body?: unknown }) {
    try {
      return await fetchImpl(url, {
        method: init.method,
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        headers: {
          accept: "application/json",
          ...(init.body === undefined ? {} : { "content-type": "application/json" }),
          ...(session ? { cookie: `${SESSION_COOKIE}=${session}` } : {}),
        },
        redirect: "manual",
        signal: AbortSignal.timeout(30_000),
      });
    } catch {
      throw new ApiError(`The tool does not answer at ${base}`);
    }
  }

  async function request(method: string, path: string, query: Query = {}, body?: unknown) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) params.set(key, String(value));
    }
    const url = `${base}${path}${params.size > 0 ? `?${params.toString()}` : ""}`;
    if (session === undefined) await signIn();
    let response = await call(url, { method, body });
    // A 401 means the call was not run, so it is safe to send it again after signing in.
    if (response.status === 401 && credentials.email && credentials.password) {
      await signIn();
      response = await call(url, { method, body });
    }
    if (response.status === 401) {
      throw new ApiError(
        "The tool asks to sign in: set NOCODE_EMAIL and NOCODE_PASSWORD, or NOCODE_SESSION",
      );
    }
    if (!response.ok) {
      throw new ApiError(
        `The tool answered ${response.status}: ${await messageOf(response)}`,
        response.status,
      );
    }
    return response.json();
  }

  return {
    get: (path, query) => request("GET", path, query),
    send: (method, path, body) => request(method, path, {}, body),
  };
}
