// Public API of @repo/environment-reader: what reads the admin API of an environment, in the
// browser as in Node. The network is the caller's: a transport.
export {
  ADMIN_TIMEOUT_MS,
  AdminReader,
  type AdminTarget,
  type Answer,
  connectionError,
  isTimeout,
  type Reading,
  requestOf,
  type Sent,
  TEST_TIMEOUT_MS,
  type TestCall,
  type Transport,
} from "./admin-reader";
export {
  ADMIN_READ_ROUTES,
  checkAdminContract,
  type ContractAnswer,
  type ContractProblem,
} from "./contract";
export { type Deployed, type EnvironmentParams, EnvironmentReader } from "./environment-reader";
export { EnvironmentError, maybeMade, RelayRefusal } from "./errors";
export { actOnPerson, readPersonExtensions } from "./person-extensions";
export { type OpenApiDocument, routesOf } from "./routes";
export { asQuery, needsRevision3 } from "./runs-query";
export {
  asksApiKey,
  checkVariables,
  declaredVariables,
  expectedVariables,
  moduleKeyRoutes,
  type VariablesCheck,
} from "./variables";
