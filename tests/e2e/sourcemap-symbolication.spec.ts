import { expect, signInConsole, test, waitForEventStored } from "./fixtures.ts"

type TargetWindow = Window & {
  readonly watchpostTarget?: {
    readonly init: (config: {
      readonly dsn: string
      readonly release: string
      readonly environment: string
      readonly failureDetail?: string
    }) => void
    readonly waitLastCrashEventId: () => Promise<string>
  }
}

test("压缩包浏览器报错通过 Debug ID 还原源码上下文并在控制台 Issue 详情可见", async ({
  page,
  context,
  env,
}) => {
  const tenant = await env.provisionTenant({ projectSlug: "checkout-web" })
  const release = "checkout-web@1.4.2"

  await env.targetApp.uploadSourceMaps({
    apiUrl: env.apiUrl,
    token: tenant.token,
    organizationSlug: tenant.organizationSlug,
    projectSlug: tenant.projectSlug,
    release,
  })

  const appPage = await context.newPage()
  await appPage.goto(env.targetApp.url)
  await appPage.evaluate(
    ({ dsn, version }) => {
      const target = (window as TargetWindow).watchpostTarget
      if (target === undefined) throw new Error("目标页未加载 watchpostTarget")
      target.init({
        dsn,
        release: version,
        environment: "production",
        failureDetail: "card-declined-smoke",
      })
    },
    { dsn: tenant.dsn, version: release },
  )
  await appPage.locator("#crash-btn").click()
  const eventId = await appPage.evaluate(async () => {
    const target = (window as TargetWindow).watchpostTarget
    if (target === undefined) throw new Error("目标页未加载 watchpostTarget")
    return target.waitLastCrashEventId()
  })
  await appPage.close()

  expect(eventId).toMatch(/^[0-9a-f]{32}$/u)
  await waitForEventStored(env.apiUrl, tenant, eventId)

  await signInConsole(page, env.consoleUrl, tenant)
  await page.goto(`${env.consoleUrl}/issues?projectId=${tenant.projectId}`)

  const issueRow = page.getByText("CheckoutPaymentRejected: card-declined-smoke")
  await expect(issueRow).toBeVisible()
  await issueRow.click()
  await page.waitForURL(/\/issues\/[^/?]+/u)

  const stackSection = page.locator("#stack-trace")
  await expect(stackSection).toBeVisible()
  await expect(stackSection.locator(".console-issue-detail-diagnostics")).toHaveCount(0)
  await expect(stackSection).toContainText("calculateCartTotal")
  await expect(stackSection).toContainText("submitOrderPayment")
  await expect(stackSection).toContainText("target-entry.ts")
  const currentSourceLines = stackSection.locator('tr[data-current="true"]')
  await expect(currentSourceLines.filter({ hasText: "submitOrderPayment" })).toHaveCount(1)
  await expect(currentSourceLines.filter({ hasText: "calculateCartTotal" })).toHaveCount(1)
  await expect(currentSourceLines.filter({ hasText: "CheckoutPaymentRejected" })).toHaveCount(1)

  await expect(page.locator(".console-issue-detail-event-user-name")).toHaveText(
    "checkout-operator",
  )
  await expect(page.locator("#breadcrumbs")).toContainText("clicked submit payment button")
  await expect(page.locator("#tags")).toContainText("checkout")
  await expect(page.locator("#highlights")).toContainText(release)
})
