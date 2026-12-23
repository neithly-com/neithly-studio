import { ApiError } from "#src/api";

/** The answer of a tool: the JSON of what it did, or the refusal of the tool as an error of the call. */
export async function respond(run: () => Promise<unknown>) {
  try {
    const answer = await run();
    return { content: [{ type: "text" as const, text: JSON.stringify(answer, null, 2) }] };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return { isError: true, content: [{ type: "text" as const, text: error.message }] };
  }
}
