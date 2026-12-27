import { RECEIVER, type Receiver } from "./emit";
import type { ExtensionEvent } from "./event";

/** An event a test has seen sent: the one its file exports, and its content as its schema gives it. */
export type Emitted = { event: ExtensionEvent; content: unknown };

/** The services of a test, with what receives the events in place of the engine. */
export function withReceiver(services: Record<string, unknown>, emitted?: Emitted[]) {
  const receive: Receiver = (event, content) => {
    // The engine refuses a content that is not the one the event says: a test sees it too.
    const read: unknown = event.schema.parse(content);
    emitted?.push({ event, content: read });
  };
  return Object.defineProperty({ ...services }, RECEIVER, { value: receive });
}
