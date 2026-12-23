import {
  ADMIN_TIMEOUT_MS,
  connectionError,
  requestOf,
  type Transport,
} from "@repo/environment-reader";

/**
 * How the command calls an environment: fetch, with the key in the header, the time `requestOf`
 * gives, and no redirect followed, which could carry the key to another host. A call that fails is
 * an EnvironmentError, whose message never quotes the request.
 */
export const fetchTransport: Transport = async (target, url, sent) => {
  try {
    return await fetch(url, requestOf(target, ADMIN_TIMEOUT_MS, sent));
  } catch (error) {
    throw connectionError(target, error, sent?.timeoutMs ?? ADMIN_TIMEOUT_MS);
  }
};
