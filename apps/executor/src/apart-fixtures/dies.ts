// A process apart that leaves with no answer.
process.once("message", () => process.exit(3));
