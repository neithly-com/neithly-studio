import { localAnswer } from "#src/lib/local/relay";

let onRefusal: ((status: number, url: string) => void) | undefined;

/**
 * Who hears of a 401 or a 403 whatever the call that got it: a call made by hand, outside the
 * query cache, still ends a session that ended and refreshes a role that changed (D2, D3).
 */
export function listenToRefusals(listener: typeof onRefusal) {
  onRefusal = listener;
}

/**
 * The fetch of the generated client: a response other than 2xx throws, with its body as `info`
 * and its status, so that TanStack Query reports it as an error. The routes of an environment the
 * browser reads (Local, ADR 0020) are answered here, from the project on this machine, and never
 * reach the server of the tool.
 */
export async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const response = (await localAnswer(url, options)) ?? (await fetch(url, options));
  const body = [204, 205, 304].includes(response.status) ? null : await response.text();
  const data = body ? (JSON.parse(body) as unknown) : {};
  if (response.status === 401 || response.status === 403) {
    onRefusal?.(response.status, url);
  }
  if (!response.ok) {
    const error: Error & { info?: unknown; status?: number } = new Error();
    error.info = data;
    error.status = response.status;
    throw error;
  }
  return data as T;
}

/**
 * What the hooks of the generated client say they throw (orval reads this name): the error above,
 * not the body of the refusal, which is its `info`.
 */
export type ErrorType<Body> = Error & { info?: Body; status?: number };
