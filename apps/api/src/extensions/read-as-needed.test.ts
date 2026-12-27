import { expect, it } from "vitest";

import { readAsNeeded } from "./read-as-needed";

it("reads what the work asks for, once each, however far one file leads to the next", async () => {
  const files: Record<string, string> = { a: "b", b: "c" };
  const reads: string[] = [];
  const { value } = await readAsNeeded(
    async (path) => {
      reads.push(path);
      return files[path];
    },
    (read) => {
      const path = [];
      for (let at: string | undefined = "a"; at !== undefined; at = read(at)) path.push(at);
      return path;
    },
  );
  expect(value).toEqual(["a", "b", "c"]);
  expect(reads).toEqual(["a", "b", "c"]);
});

it("fails as a read does, rather than work without the file", async () => {
  await expect(
    readAsNeeded(
      () => Promise.reject(new Error("The executor does not answer")),
      (read) => read("a"),
    ),
  ).rejects.toThrow("The executor does not answer");
});
