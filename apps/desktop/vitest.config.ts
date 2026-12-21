import { defineConfig } from "vitest/config";

// `launch/` is for Playwright (`pnpm test:launch`), which needs the Electron binary.
export default defineConfig({ test: { include: ["src/**/*.test.ts"] } });
