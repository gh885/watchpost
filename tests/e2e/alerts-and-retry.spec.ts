import { errorPayload, makeEventId } from "../shared/envelope.ts"
import { reloadUntil, sendAndWaitEvent, signInConsole } from "./actions.ts"
import { expect, test } from "./fixtures.ts"

test("控制台创建告警规则后触发命中、投递失败并可通过手动重试成功送达", async ({ page, env }) => {
  const tenant = await env.provisionTenant({ projectSlug: "alerts-web" })
  env.webhook.enqueueStatuses([404, 200])

  await signInConsole(page, env.consoleUrl, tenant)
  await page.goto(`${env.consoleUrl}/settings/projects/${tenant.projectId}/alerts`)

  await page.getByRole("button", { name: "新建规则" }).click()
  await page.getByLabel("名称").fill("新问题 Webhook 告警")
  await page.getByLabel("静默（秒）").fill("0")
  await page.getByLabel("webhook 地址").fill(env.webhook.url)
  await page.getByRole("button", { name: "创建" }).click()

  await expect(page.getByText("新问题 Webhook 告警")).toBeVisible()

  await sendAndWaitEvent(
    env,
    tenant,
    makeEventId(0xa101),
    errorPayload({
      timestamp: Math.floor(Date.now() / 1000),
      environment: "production",
      type: "TypeError",
      value: "alert-smoke-failure",
      frames: [
        { filename: "src/alert-probe.ts", function: "runAlertProbe", lineno: 12, in_app: true },
      ],
    }),
  )
  await env.flushActionLogWindow()

  await expect
    .poll(() => env.webhook.received().length, { message: "等待首次失败投递到达本地 webhook" })
    .toBe(1)

  await reloadUntil(page, async (timeout) => {
    await expect(page.getByRole("button", { name: "重试" })).toBeVisible({ timeout })
  })

  await expect(page.getByText("失败", { exact: true })).toBeVisible()
  await expect(page.getByText("最后错误：")).toBeVisible()
  await expect(page.getByText("http_404")).toBeVisible()

  await page.getByRole("button", { name: "重试" }).click()

  await expect
    .poll(() => env.webhook.received().length, { message: "等待手动重试再次投递到 webhook" })
    .toBe(2)

  await reloadUntil(page, async (timeout) => {
    await expect(page.getByText("已投递", { exact: true })).toBeVisible({ timeout })
  })

  await expect(page.getByRole("button", { name: "重试" })).toHaveCount(0)
  const secondDelivery = env.webhook.received()[1]
  expect(secondDelivery?.method).toBe("POST")
  expect(secondDelivery?.body).toContain("新问题 Webhook 告警")
})
