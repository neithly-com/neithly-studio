import { AppWindow, type LucideIcon, Server } from "lucide-react";

import type { ApplicationType } from "#src/api/generated/api.schemas";

/** The icon of an application, by its family. A family added to the API does not compile until drawn here. */
export const FAMILY_ICONS: Record<ApplicationType, LucideIcon> = { api: Server, web: AppWindow };

/** How the console names the family of an application: the same word in every language. */
export const FAMILY_LABELS: Record<ApplicationType, string> = { api: "API", web: "Web" };
