import { openTargetPage, signInConsole, waitForEventStored } from "./actions.ts"
import { expect, test } from "./fixtures.ts"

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

  const target = await openTargetPage(context, env.targetApp.url, {
    dsn: tenant.dsn,
    release,
    environment: "production",
    failureDetail: "card-declined-smoke",
  })
  let eventId: string
  try {
    await target.page.locator("#crash-btn").click()
    eventId = await target.waitLastCrashEventId()
  } finally {
    await target.page.close()
  }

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
  await expect(stackSection.locator('[data-slot="alert"]')).toHaveCount(0)
  await expect(stackSection).toContainText("calculateCartTotal")
  await expect(stackSection).toContainText("submitOrderPayment")
  await expect(stackSection).toContainText("target-entry.ts")
  const collapsedHeaders = stackSection.locator(
    'button.console-issue-detail-frame-header[data-frame-header="true"][aria-expanded="false"]',
  )
  await expect(collapsedHeaders).toHaveCount(2)
  await collapsedHeaders.first().click()
  await expect(collapsedHeaders).toHaveCount(1)
  await collapsedHeaders.first().click()
  await expect(collapsedHeaders).toHaveCount(0)
  const currentSourceLines = stackSection.locator(
    '.console-issue-detail-frame-source-row[data-current="true"]',
  )
  await expect(currentSourceLines.filter({ hasText: "submitOrderPayment" })).toHaveCount(1)
  await expect(currentSourceLines.filter({ hasText: "calculateCartTotal" })).toHaveCount(1)
  await expect(currentSourceLines.filter({ hasText: "CheckoutPaymentRejected" })).toHaveCount(1)

  await expect(page.locator(".console-issue-detail-event")).toContainText("checkout-operator")
  await expect(page.locator("#breadcrumbs")).toContainText("clicked submit payment button")
  await expect(page.locator("#tags")).toContainText("checkout")
  await expect(page.locator("#highlights")).toContainText(release)
})
