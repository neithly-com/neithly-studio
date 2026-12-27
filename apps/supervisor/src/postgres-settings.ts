/**
 * The settings the tool's Postgres starts with, as `-c` arguments. Kept apart from `config.ts`,
 * which is over the size limit.
 */
export function postgresSettings(port: number): string[] {
  const settings = [
    "listen_addresses=127.0.0.1",
    `port=${port}`,
    // The databases of the projects' Dev are here too: an error logs neither its statement
    // nor its detail (« Failing row contains (…) »), which hold the data of their users. Its
    // message stays, and the client that sent it has the rest.
    "log_error_verbosity=terse",
    "log_min_error_statement=panic",
    // Each application of a Dev is a generated API with 2 connections at rest, 5 or 6 under the
    // console's reads of its admin API, and 16 at most (its pool of 10, the pools of the admin API,
    // and one that listens). At the default of 100 (97 usable), 30 applications used 96 and the
    // others failed with « remaining connection slots are reserved »; the migrations too. 400
    // holds 30 applications at their peak (480 if every one hit its 16) with room for the tool's
    // own. An idle slot costs a few kB of shared memory, a used one the memory of its backend.
    "max_connections=400",
  ];
  return settings.flatMap((setting) => ["-c", setting]);
}
