// The tables of the project, one file each in tables/, exported here for drizzle-kit.
export * from "./tables/accounts";
export * from "./tables/applications";
export * from "./tables/deployments";
export * from "./tables/drafts";
export * from "./tables/environments";
export * from "./tables/hidden-stats";
export * from "./tables/invitations";
export * from "./tables/merge-requests";
export * from "./tables/projects";
export * from "./tables/repositories";
export * from "./tables/saved-views";
// Its tables live with the engine, and share these migrations.
export * from "@repo/workflow/tables";
