import { defineExtension, number } from "@neithly-com/sdk";

// The only file an extension must have: who it is, and what a person can set when adding it.
export default defineExtension({
  id: "ada/word-tools",
  name: "Word tools",
  version: "0.1.0",
  description: "Counts the words of a text and keeps notes about them.",
  license: "MIT",
  icon: "assets/icon.png",
  targets: ["nestjs"],
  settings: {
    // A setting is asked when the extension is added, and read as `settings.perMinute` in the code.
    perMinute: number("Words read in a minute", { default: 230 }),
  },
  exclude: ["**/*.test.ts"],
});
