import { defineConfig } from "@playwright/test";

// Starts the application itself: no server to wait for. One at a time, each window is a process.
export default defineConfig({
  testDir: "launch",
  forbidOnly: true,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  reporter: [["list"]],
});
