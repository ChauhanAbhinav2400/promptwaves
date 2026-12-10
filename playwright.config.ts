import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";
const edge = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/server.ts",
  workers: 1,
  timeout: 60000,
  use: {
    video:
      process.env.RECORD_DEMO === "true"
        ? { mode: "on", size: { width: 1440, height: 1000 } }
        : "off",
    viewport: { width: 1440, height: 1000 },
    launchOptions: {
      executablePath:
        process.env.BROWSER_PATH || (existsSync(edge) ? edge : undefined),
    },
  },
});
