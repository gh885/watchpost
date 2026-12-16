import { expect, test as base, type BrowserContext, type Page } from "@playwright/test"

import { buildEventEnvelope } from "../shared/envelope.ts"
import { createE2ERuntime, type E2ERuntimeHandle, type Tenant } from "./runtime.ts"

export type ProbeRequest = {
  readonly url: string
  readonly status: number
  readonly rateLimits: string | null
  readonly retryAfter: string | null
}

export type ProbeResult = { readonly eventId: string; readonly requests: readonly ProbeRequest[] }

export type TargetConfig = {
  readonly dsn: string
  readonly release: string
  readonly environment: string
  readonly failureDetail?: string
}

type TargetApi = {
  readonly init: (config: TargetConfig) => void
  readonly waitLastCrashEventId: () => Promise<string>
  readonly captureWithFetchProbe: (message: string) => Promise<ProbeResult>
}
type TargetWindow = Window & { readonly watchpostTarget?: TargetApi }

export const test = base.extend<
  { readonly env: E2ERuntimeHandle },
  { readonly runtime: E2ERuntimeHandle }
>({
  runtime: [
    async ({ browserName }, use) => {
      if (browserName.length === 0) throw new Error("缺少浏览器名称")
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
  const submit = page.getByRole("button", { name: "登录" })
  await expect(async () => {
    await page.getByLabel("邮箱").fill(tenant.email)
    await page.getByLabel("密码").fill(tenant.password)
    await expect(submit).toBeVisible({ timeout: 2_000 })
  }).toPass({ timeout: 15_000 })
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
      async () =>
        (
          await fetch(`${apiUrl}/api/${tenant.projectId}/events/${eventId}`, {
            headers: { authorization: `Bearer ${tenant.token}` },
          })
        ).status,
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
  check: () => Promise<void>,
  timeoutMs = 15_000,
): Promise<void> => {
  await expect(async () => {
    await page.reload()
    await check()
  }).toPass({ timeout: timeoutMs })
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
    const target = (window as TargetWindow).watchpostTarget
    if (target === undefined) throw new Error("目标页未加载 watchpostTarget")
    target.init(cfg)
  }, config)
  return {
    page,
    waitLastCrashEventId: () =>
      page.evaluate(() => {
        const target = (window as TargetWindow).watchpostTarget
        if (target === undefined) throw new Error("目标页未加载 watchpostTarget")
        return target.waitLastCrashEventId()
      }),
    captureWithFetchProbe: (message: string) =>
      page.evaluate((msg) => {
        const target = (window as TargetWindow).watchpostTarget
        if (target === undefined) throw new Error("目标页未加载 watchpostTarget")
        return target.captureWithFetchProbe(msg)
      }, message),
  }
}
