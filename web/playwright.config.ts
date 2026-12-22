import { defineConfig, devices } from "@playwright/test"

export default defineConfig({
  testDir: "e2e",
  expect: { timeout: 15_000 },
  // The processor needs up to a second for each picture of the city, and the demo test draws many.
  timeout: 60_000,
  // Each test draws the map on the processor. More at once is no faster and pushes slow tests past their limit.
  workers: 3,
  use: {
    ...devices["Desktop Chrome"],
    baseURL: "http://localhost:4173",
    // Headless Chromium has no GPU, so the map is drawn with the software renderer.
    launchOptions: { args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--ignore-gpu-blocklist"] },
  },
  webServer: {
    command: "npm run build && npm run preview -- --port 4173 --strictPort",
    url: "http://localhost:4173",
    timeout: 120_000,
  },
})
