// Shared by the browser and Node, one file per subject, each exported here.
// What each kind of application can do, so that the console and the API ask it from one place.
export { APP_KINDS, familyCan, servesAdmin } from "@repo/extensions";
export * from "./accounts";
export * from "./admin";
export * from "./admin-filters";
export * from "./confirmations";
export * from "./element-index";
export * from "./extension-screens";
export * from "./extensions";
export * from "./table-types";
export {
  screen as extensionScreenSchema,
  type Screen as ExtensionScreen,
  type Component as ExtensionScreenComponent,
  type Messages,
  UI_VERSION as EXTENSION_UI_VERSION,
  sayIn,
} from "@repo/extensions/screens";
export * from "./packages";
export * from "./person-extensions";
export * from "./project-routes";
export * from "./repository-routes";
export * from "./projects";
export * from "./repository";
export * from "./repository-problems";
export * from "./route-overrides";
export * from "./test-mode";
export * from "./tool";
export * from "./secrets";
