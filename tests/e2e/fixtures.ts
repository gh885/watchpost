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
  baseURL: async ({ runtime }, use) => {
    await use(runtime.consoleUrl)
  },
  page: async ({ page }, use) => {
    const errors: string[] = []
    const onPageError = (error: Error) => {
      errors.push(`pageerror: ${error.stack ?? error.message}`)
    }
    const onConsole = (message: { type: () => string; text: () => string }) => {
      if (message.type() === "error") errors.push(`console.error: ${message.text()}`)
    }
    page.on("pageerror", onPageError)
    page.on("console", onConsole)
    try {
      await use(page)
    } finally {
      page.off("pageerror", onPageError)
      page.off("console", onConsole)
    }
    expect(errors, `控制台页面出现未预期前端错误：\n${errors.join("\n")}`).toEqual([])
  },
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
