import { z } from "zod";

/** What the server needs to reach the tool: its address, and the API key it acts with. */
export interface Credentials {
  /** The address of the API of the tool, with no trailing slash. */
  url: string;
  /** An API key of an account (ADR 0051), sent as `Authorization: Bearer`. */
  key?: string;
  /** Headers sent with every call, for a proxy in front of the tool. Secrets: never shown. */
  headers?: Record<string, string>;
}

/**
 * Why the API refused: its code, the job of the checks it waits for, the warnings that hold it, and
 * the request a person answers.
 */
export type Refusal = Omit<z.output<typeof refusalSchema>, "message">;

/** A call the API refused or could not answer, in a sentence for the assistant that asked. */
export class ApiError extends Error {
  /** The status the API answered, when it answered. */
  constructor(
    message: string,
    readonly status?: number,
    readonly refusal: Refusal = {},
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

/** Longer than the 35 s the API gives the test mode, or a call that acted reads as unanswered. */
const TIMEOUT_MS = 40_000;

const refusalSchema = z.object({
  message: z.union([z.string(), z.array(z.string()).transform((all) => all.join("; "))]).optional(),
  problem: z.string().optional(),
  jobId: z.string().optional(),
  confirmationId: z.string().optional(),
  warnings: z.array(z.object({ kind: z.string(), jobId: z.string().optional() })).optional(),
});

/** What a refusal of the API says: nothing more than its status when it is not one of its own. */
async function refusalOf(response: Response) {
  const body: unknown = await response.json().catch(() => {
    // Not JSON: a proxy in front of the tool, whose status says enough.
    return undefined;
  });
  const { message = response.statusText, ...refusal } = refusalSchema.safeParse(body).data ?? {};
  return { message, refusal };
}

/**
 * The API as an account sees it (ADR 0050): every call carries the API key of the account
 * (ADR 0051), so the rights of the key decide what is read, as in the console. A tool with no
 * account yet asks nothing.
 */
export function createApi(credentials: Credentials, fetchImpl: typeof fetch = fetch): Api {
  const base = credentials.url.replace(/\/+$/, "");

  async function call(url: string, init: { method: string; body?: unknown }) {
    try {
      return await fetchImpl(url, {
        method: init.method,
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        headers: {
          // First: the headers of the server itself win.
          ...credentials.headers,
          accept: "application/json",
          ...(init.body === undefined ? {} : { "content-type": "application/json" }),
          ...(credentials.key ? { authorization: `Bearer ${credentials.key}` } : {}),
        },
        redirect: "manual",
        signal: AbortSignal.timeout(TIMEOUT_MS),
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
    const response = await call(url, { method, body });
    if (response.status === 401) {
      throw new ApiError(
        credentials.key
          ? "The tool refused NEITHLY_STUDIO_API_KEY: it is wrong or revoked. Make a key in Account > API keys"
          : "The tool asks for an API key: make one in Account > API keys and set NEITHLY_STUDIO_API_KEY",
      );
    }
    if (!response.ok) {
      const { message, refusal } = await refusalOf(response);
      throw new ApiError(
        `The tool answered ${response.status}: ${message}`,
        response.status,
        refusal,
      );
    }
    return response.json();
  }

  return {
    get: (path, query) => request("GET", path, query),
    send: (method, path, body) => request(method, path, {}, body),
  };
}
