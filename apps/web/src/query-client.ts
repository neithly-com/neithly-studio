import { FAILED_DEPENDENCY } from "@repo/schemas";
import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";

import { listenToRefusals } from "#src/api/fetch";
import { getListProjectsQueryKey, getReadSessionQueryKey } from "#src/api/generated/api";
import { followProjects } from "#src/lib/local/relay";

/** The generated client throws an Error with the HTTP status for any response other than 2xx. */
function isClientError(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    typeof error.status === "number" &&
    error.status < 500 &&
    // What the platform asked failed: an environment, a host. It may go through the next time.
    error.status !== FAILED_DEPENDENCY
  );
}

/** A 401: the session ended (signed out elsewhere, or after 30 days). */
function isSignedOut(error: unknown) {
  return typeof error === "object" && error !== null && "status" in error && error.status === 401;
}

export function createQueryClient() {
  // A session that ended: read it again, and the screen to sign in takes the place of the page
  // (`SessionGate`), which comes back as it was once signed in.
  const signedOut = (error: unknown) => {
    if (isSignedOut(error)) {
      void queryClient.invalidateQueries({ queryKey: getReadSessionQueryKey() });
    }
  };
  const queryClient: QueryClient = new QueryClient({
    queryCache: new QueryCache({ onError: signedOut }),
    mutationCache: new MutationCache({ onError: signedOut }),
    defaultOptions: {
      queries: {
        // A 4xx answer will not change by asking again; a network or server error may.
        retry: (failureCount, error) => !isClientError(error) && failureCount < 3,
      },
    },
  });
  // A refusal of any call, made through the cache or not: a 401 means the session ended, a 403 that
  // the role may have changed since the page read it. Read again, the screen follows (D2, D3): the
  // sign-in takes the place of the page, and a reader loses the buttons of a developer.
  listenToRefusals((_status, url) => {
    // Not the read of the session itself: it would ask again for what it just got.
    if (new URL(url, location.origin).pathname.split("/").at(-1) !== "session") {
      void queryClient.invalidateQueries({ queryKey: getReadSessionQueryKey() });
    }
  });
  // The relay of the browser tells Local from the list of the projects the pages read (ADR 0020).
  followProjects(queryClient, getListProjectsQueryKey());
  return queryClient;
}
