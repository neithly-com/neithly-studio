// A process apart that never answers, and stays: it is the timeout that ends it.
process.once("message", () => {
  setInterval(() => undefined, 1000);
});
