// A process apart that says why it cannot do the task.
process.once("message", () => {
  process.send?.({ failed: "cannot index" }, undefined, {}, () => process.disconnect?.());
});
