import { useReadToolVersion } from "#src/api/generated/api";

/**
 * The version of the tool and the newer one (ADR 0040). The API asks GitHub at most once a day:
 * read again each hour, not at each page.
 */
export const useToolVersion = () => useReadToolVersion({ query: { staleTime: 60 * 60 * 1000 } });
