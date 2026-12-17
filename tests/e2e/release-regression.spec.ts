import { errorPayload } from "../shared/envelope.ts"
import { expect, reloadUntil, sendAndWaitEvent, signInConsole, test } from "./fixtures.ts"

const releasePayload = (release: string, timestamp: number) =>
  errorPayload({
    timestamp,
    environment: "production",
    release,
    type: "RangeError",
    value: "release-regression-smoke",
    frames: [
      {
        filename: "src/release-gate.ts",
        function: "validateVersionGate",
        lineno: 24,
        in_app: true,
      },
    ],
  })

test("在下一个 Release 中解决后旧版本不回归、新版本自动重开并在 Releases 列表可见", async ({
  page,
  env,
}) => {
  const tenant = await env.provisionTenant({ projectSlug: "releases-web" })
  const baseTime = Math.floor(Date.now() / 1000)

  await sendAndWaitEvent(
    env,
    tenant,
    "b1000000000040008000000000000001",
    releasePayload("web@1.0.0", baseTime),
  )

  await signInConsole(page, env.consoleUrl, tenant)
  await page.goto(`${env.consoleUrl}/issues?projectId=${tenant.projectId}`)

  const issueLink = page.getByText("release-regression-smoke")
  await expect(issueLink).toBeVisible()
  await issueLink.click()
  await page.waitForURL(/\/issues\/[^/?]+/u)

  await page.getByRole("button", { name: "更多解决选项" }).click()
  await page.getByRole("menuitem", { name: "下一个 Release" }).click()

  await expect(page.locator(".console-issue-detail-meta")).toContainText("已解决")
  await expect(page.getByRole("button", { name: "取消解决" })).toBeVisible()

  await sendAndWaitEvent(
    env,
    tenant,
    "b1000000000040008000000000000002",
    releasePayload("web@1.0.0", baseTime + 10),
  )

  await page.reload()
  await expect(page.locator(".console-issue-detail-meta")).toContainText("已解决")

  await sendAndWaitEvent(
    env,
    tenant,
    "b1000000000040008000000000000003",
    releasePayload("web@1.1.0", baseTime + 20),
  )

  await reloadUntil(page, async () => {
    await expect(page.getByRole("button", { name: "解决", exact: true })).toBeVisible()
  })

  await page.goto(`${env.consoleUrl}/events/releases?projectId=${tenant.projectId}`)
  await expect(page.getByRole("link", { name: "web@1.0.0" })).toBeVisible()
  await expect(page.getByRole("link", { name: "web@1.1.0" })).toBeVisible()
})
