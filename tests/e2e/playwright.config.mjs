// Testy na PRAWDZIWYCH bibliotekach (epub.js, idb) i na zbudowanej aplikacji. Uruchamiane automatycznie na GitHubie (.github/workflows/test.yml).
// Lokalnie, po `npm install` i `npx playwright install chromium`:  npm run test:e2e
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  testMatch: "*.spec.mjs",
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]] : "list",
  outputDir: "test-results",
  use: { baseURL: "http://localhost:4173", serviceWorkers: "allow", trace: "retain-on-failure" },
  // Build produkcyjny + preview: tylko wtedy rejestruje się service worker (test offline).
  webServer: { command: "npm run build && npm run preview -- --port 4173 --strictPort", cwd: "../..", url: "http://localhost:4173", reuseExistingServer: true, timeout: 120_000 }
});
