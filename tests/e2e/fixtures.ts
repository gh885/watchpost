import { expect, test as base } from "@playwright/test"

import { createE2ERuntime, type E2ERuntimeHandle } from "./runtime.ts"

export const test = base.extend<
  { readonly env: E2ERuntimeHandle },
  { readonly runtime: E2ERuntimeHandle }
>({
  runtime: [
    async ({ browserName: _browserName }, use) => {
      const runtime = await createE2ERuntime()
      try {
        await use(runtime)
      } finally {
        await runtime.dispose()
      }
    },
    { scope: "worker" },
  ],
  env: async ({ runtime }, use) => {
    const stop = await runtime.startTestWorkers()
    try {
      await use(runtime)
    } finally {
      await stop()
    }
  },
})

export { expect }
