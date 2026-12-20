import { resolve } from "node:path"

import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite-plus"
import { playwright } from "vite-plus/test/browser-playwright"

export default defineConfig({
  plugins: [tailwindcss(), react()],
  resolve: {
    alias: {
      "#": resolve(import.meta.dirname, "./src"),
      "@": resolve(import.meta.dirname, "./src/ui"),
    },
  },
  test: {
    name: "browser",
    browser: {
      enabled: true,
      provider: playwright({ contextOptions: { reducedMotion: "reduce" } }),
      headless: true,
      instances: [{ browser: "chromium" }],
      viewport: { width: 1280, height: 720 },
      screenshotFailures: false,
    },
    include: ["test/**/*.browser.test.tsx"],
  },
})
