/** What the server needs to reach the tool: its address, and the API key it acts with. */
export interface Credentials {
  /** The address of the API of the tool, with no trailing slash. */
  url: string;
  /** An API key of an account (ADR 0051), sent as `Authorization: Bearer`. */
  key?: string;
}

/** A call the API refused or could not answer, in a sentence for the assistant that asked. */
export class ApiError extends Error {}

export type Query = Record<string, string | number | undefined>;

export interface Api {
  /** Reads a route of the API. There is no other verb: this server only reads (ADR 0050). */
  get: (path: string, query?: Query) => Promise<unknown>;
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
 * The API as an account sees it (ADR 0050): every call carries the API key of the account
 * (ADR 0051), so the rights of the key decide what is read, as in the console. A tool with no
 * account yet asks nothing.
 */
export function createApi(credentials: Credentials, fetchImpl: typeof fetch = fetch): Api {
  const base = credentials.url.replace(/\/+$/, "");

  async function call(url: string) {
    try {
      return await fetchImpl(url, {
        headers: {
          accept: "application/json",
          ...(credentials.key ? { authorization: `Bearer ${credentials.key}` } : {}),
        },
        redirect: "manual",
        signal: AbortSignal.timeout(30_000),
      });
    } catch {
      throw new ApiError(`The tool does not answer at ${base}`);
    }
  }

  return {
    async get(path, query = {}) {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(query)) {
        if (value !== undefined) params.set(key, String(value));
      }
      const url = `${base}${path}${params.size > 0 ? `?${params.toString()}` : ""}`;
      const response = await call(url);
      if (response.status === 401) {
        throw new ApiError(
          credentials.key
            ? "The tool refused NOCODE_API_KEY: it is wrong or revoked. Make a key in Preferences > API keys"
            : "The tool asks for an API key: make one in Preferences > API keys and set NOCODE_API_KEY",
        );
      }
      if (!response.ok) {
        throw new ApiError(`The tool answered ${response.status}: ${await messageOf(response)}`);
      }
      return response.json();
    },
  };
}
