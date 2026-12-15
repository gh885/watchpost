import { expect, test as base, type Page } from "@playwright/test"

import { createE2ERuntime, type E2ERuntimeHandle, type Tenant } from "./runtime.ts"

export type WorkerFixtures = {
  readonly runtime: E2ERuntimeHandle
}

export type TestFixtures = {
  readonly env: E2ERuntimeHandle
}

export const test = base.extend<TestFixtures, WorkerFixtures>({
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
    const stopWorkers = await runtime.startTestWorkers()
    try {
      await use(runtime)
    } finally {
      await stopWorkers()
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
  const submitButton = page.getByRole("button", { name: "登录" })
  await expect(async () => {
    await emailInput.fill(tenant.email)
    await passwordInput.fill(tenant.password)
    await expect(submitButton).toBeVisible({ timeout: 2_000 })
  }).toPass({ timeout: 15_000 })
  await submitButton.click()
  await page.waitForURL(/\/issues/u)
}

export const buildEventEnvelope = (
  eventId: string,
  payload: Readonly<Record<string, unknown>>,
): string =>
  `${JSON.stringify({ event_id: eventId })}\n${JSON.stringify({ type: "event" })}\n${JSON.stringify({ event_id: eventId, ...payload })}\n`

export const waitForEventStored = async (
  apiUrl: string,
  tenant: Pick<Tenant, "projectId" | "token">,
  eventId: string,
  timeoutMs = 15_000,
): Promise<void> => {
  await expect
    .poll(
      async () => {
        const response = await fetch(`${apiUrl}/api/${tenant.projectId}/events/${eventId}`, {
          headers: { authorization: `Bearer ${tenant.token}` },
        })
        return response.status
      },
      { message: `等待事件 ${eventId} 落库`, timeout: timeoutMs, intervals: [100] },
    )
    .toBe(200)
}
