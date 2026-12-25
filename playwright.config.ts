import { env } from "node:process"

import { defineConfig } from "@playwright/test"

const isCi = env.CI !== undefined && env.CI !== "" && env.CI !== "false" && env.CI !== "0"

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "**/*.spec.ts",
  globalSetup: "./tests/e2e/global-setup.ts",
  fullyParallel: true,
  forbidOnly: isCi,
  workers: 4,
  retries: 0,
  timeout: 60_000,
  expect: {
    timeout: 15_000,
  },
  reporter: isCi ? [["list"], ["github"]] : [["list"]],
  use: {
    browserName: "chromium",
    headless: true,
    locale: "zh-CN",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
})
