import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  use: { browserName: "chromium", viewport: { width: 1000, height: 800 } },
  reporter: "list",
});
