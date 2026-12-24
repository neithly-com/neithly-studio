import { Logger } from "@nestjs/common";
import { ExtensionStore } from "@repo/extensions/store";

/**
 * The extensions of the instance (ADR 0036), those the API imports into `dir`, read again as one
 * comes or goes. One that is not valid is left out and logged.
 */
export function extensionStore(dir: string) {
  const logger = new Logger("Extensions");
  return new ExtensionStore(dir, (message) => logger.warn(message));
}
