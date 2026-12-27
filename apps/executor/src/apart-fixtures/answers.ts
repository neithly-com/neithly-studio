// A process apart that answers at once with what it was given, counted: for the tests of `apart.ts`.
process.once("message", (files: unknown[]) => {
  process.send?.({ found: { elements: [], problems: [], seen: files.length } }, undefined, {}, () =>
    process.disconnect?.(),
  );
});
