import { expect, test as base, type BrowserContext, type Page } from "@playwright/test"

import { buildEventEnvelope } from "../shared/envelope.ts"
import { createE2ERuntime, type E2ERuntimeHandle, type Tenant } from "./runtime.ts"
import type { ProbeResult, TargetConfig } from "./target-protocol.ts"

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

export const signInConsole = async (
  page: Page,
  consoleUrl: string,
  tenant: Pick<Tenant, "email" | "password">,
): Promise<void> => {
  await page.goto(`${consoleUrl}/login`, { waitUntil: "networkidle" })
  const emailInput = page.getByLabel("邮箱")
  const passwordInput = page.getByLabel("密码")
  const submit = page.getByRole("button", { name: "登录" })
  await expect(emailInput).toBeVisible({ timeout: 15_000 })
  await emailInput.fill(tenant.email)
  await passwordInput.fill(tenant.password)
  await submit.click()
  await page.waitForURL(/\/issues/u)
}

export const waitForEventStored = async (
  apiUrl: string,
  tenant: Pick<Tenant, "projectId" | "token">,
  eventId: string,
  timeoutMs = 15_000,
): Promise<void> => {
  await expect
    .poll(
      async () => {
        const res = await fetch(`${apiUrl}/api/${tenant.projectId}/events/${eventId}`, {
          headers: { authorization: `Bearer ${tenant.token}` },
        })
        if (res.status !== 200 && res.status !== 404) {
          throw new Error(`轮询事件 ${eventId} 异常状态：HTTP ${res.status} ${await res.text()}`)
        }
        return res.status
      },
      { message: `等待事件 ${eventId} 落库`, timeout: timeoutMs, intervals: [100] },
    )
    .toBe(200)
}

export const sendAndWaitEvent = async (
  env: E2ERuntimeHandle,
  tenant: Pick<Tenant, "projectId" | "publicKey" | "token">,
  eventId: string,
  payload: Readonly<Record<string, unknown>>,
): Promise<void> => {
  const res = await env.sendEnvelope(
    tenant.projectId,
    tenant.publicKey,
    buildEventEnvelope(eventId, payload),
  )
  expect(res.status).toBe(200)
  await waitForEventStored(env.apiUrl, tenant, eventId)
}

export const reloadUntil = async (
  page: Page,
  check: (timeoutMs: number) => Promise<void>,
  timeoutMs = 15_000,
): Promise<void> => {
  await expect(async () => {
    await page.reload()
    await check(500)
  }).toPass({ timeout: timeoutMs, intervals: [200] })
}

export const openTargetPage = async (
  context: BrowserContext,
  url: string,
  config: TargetConfig,
  setup?: (page: Page) => void,
) => {
  const page = await context.newPage()
  setup?.(page)
  await page.goto(url)

  await page.evaluate((cfg) => {
    if (window.watchpostTarget === undefined) throw new Error("目标页未加载 watchpostTarget")
    window.watchpostTarget.init(cfg)
  }, config)
  return {
    page,
    waitLastCrashEventId: (): Promise<string> =>
      page.evaluate(() => {
        if (window.watchpostTarget === undefined) throw new Error("目标页未加载 watchpostTarget")
        return window.watchpostTarget.waitLastCrashEventId()
      }),
    captureWithFetchProbe: (message: string): Promise<ProbeResult> =>
      page.evaluate((msg) => {
        if (window.watchpostTarget === undefined) throw new Error("目标页未加载 watchpostTarget")
        return window.watchpostTarget.captureWithFetchProbe(msg)
      }, message),
  }
}
