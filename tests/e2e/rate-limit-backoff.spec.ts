import { openTargetPage, signInConsole, waitForEventStored } from "./actions.ts"
import { expect, test } from "./fixtures.ts"

test("浏览器跨源超额收到 429 后 SDK 自动退避且用量页同源展示", async ({ page, context, env }) => {
  const tenant = await env.provisionTenant({ projectSlug: "quota-web", eventQuotaPerHour: 1 })
  const target = await openTargetPage(context, env.targetApp.url, {
    dsn: tenant.dsn,
    release: "quota-web@1.0.0",
    environment: "production",
  })

  try {
    const first = await target.captureWithFetchProbe("quota-event-accepted")
    expect(first.requests).toHaveLength(1)
    await waitForEventStored(env.apiUrl, tenant, first.eventId)

    const second = await target.captureWithFetchProbe("quota-event-rate-limited")
    expect(second.requests).toHaveLength(1)
    expect(second.requests[0]?.status).toBe(429)

    const third = await target.captureWithFetchProbe("quota-event-backed-off-by-sdk")
    expect(third.requests).toHaveLength(0)
  } finally {
    await target.page.close()
  }

  await signInConsole(page, env.consoleUrl, tenant)
  await page.goto(`${env.consoleUrl}/settings/organization/stats`)

  const table = page.getByRole("table")
  const projectRow = page.getByRole("row", { name: /quota-web/u })
  await expect(projectRow).toBeVisible()
  const headers = await table.getByRole("columnheader").allTextContents()
  const columnIndex = (label: string): number => {
    const index = headers.findIndex((name) => name.trim() === label)
    expect(index, `用量表缺少列：${label}`).toBeGreaterThanOrEqual(0)
    return index
  }
  const cells = projectRow.getByRole("cell")
  await expect(cells.nth(columnIndex("错误总数"))).toHaveText("2")
  await expect(cells.nth(columnIndex("已接收错误"))).toHaveText("1")
  await expect(cells.nth(columnIndex("已过滤错误"))).toHaveText("0")
  await expect(cells.nth(columnIndex("限流错误"))).toHaveText("1")
  await expect(cells.nth(columnIndex("非法错误"))).toHaveText("0")
})
