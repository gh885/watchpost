import { buildEventEnvelope, expect, signInConsole, test, waitForEventStored } from "./fixtures.ts"

const buildReleaseErrorEnvelope = (eventId: string, release: string, timestamp: number): string =>
  buildEventEnvelope(eventId, {
    timestamp,
    level: "error",
    environment: "production",
    release,
    exception: {
      values: [
        {
          type: "RangeError",
          value: "release-regression-smoke",
          stacktrace: {
            frames: [
              {
                filename: "src/release-gate.ts",
                function: "validateVersionGate",
                lineno: 24,
                in_app: true,
              },
            ],
          },
        },
      ],
    },
  })

test("在下一个 Release 中解决后旧版本不回归、新版本自动重开并在 Releases 列表可见", async ({
  page,
  env,
}) => {
  const tenant = await env.provisionTenant({ projectSlug: "releases-web" })
  const baseTime = Math.floor(Date.now() / 1000)

  const initialEventId = "b1000000000040008000000000000001"
  const initialResponse = await env.sendEnvelope(
    tenant.projectId,
    tenant.publicKey,
    buildReleaseErrorEnvelope(initialEventId, "web@1.0.0", baseTime),
  )
  expect(initialResponse.status).toBe(200)
  await waitForEventStored(env.apiUrl, tenant, initialEventId)

  await signInConsole(page, env.consoleUrl, tenant)
  await page.goto(`${env.consoleUrl}/issues?projectId=${tenant.projectId}`)

  const issueLink = page.getByText("release-regression-smoke")
  await expect(issueLink).toBeVisible()
  await issueLink.click()
  await page.waitForURL(/\/issues\/[^/?]+/u)

  await page.getByRole("button", { name: "更多解决选项" }).click()
  await page.getByRole("menuitem", { name: "在下一个 Release 中解决" }).click()

  await expect(page.locator(".console-issue-detail-meta")).toContainText("已解决")
  await expect(page.getByRole("button", { name: "重新打开" })).toBeVisible()

  const sameReleaseEventId = "b1000000000040008000000000000002"
  const sameReleaseResponse = await env.sendEnvelope(
    tenant.projectId,
    tenant.publicKey,
    buildReleaseErrorEnvelope(sameReleaseEventId, "web@1.0.0", baseTime + 10),
  )
  expect(sameReleaseResponse.status).toBe(200)
  await waitForEventStored(env.apiUrl, tenant, sameReleaseEventId)

  await page.reload()
  await expect(page.locator(".console-issue-detail-meta")).toContainText("已解决")

  const nextReleaseEventId = "b1000000000040008000000000000003"
  const nextReleaseResponse = await env.sendEnvelope(
    tenant.projectId,
    tenant.publicKey,
    buildReleaseErrorEnvelope(nextReleaseEventId, "web@1.1.0", baseTime + 20),
  )
  expect(nextReleaseResponse.status).toBe(200)
  await waitForEventStored(env.apiUrl, tenant, nextReleaseEventId)

  await expect(async () => {
    await page.reload()
    await expect(page.getByRole("button", { name: "标记已解决" })).toBeVisible()
  }).toPass({ timeout: 15_000 })

  await page.goto(`${env.consoleUrl}/events/releases?projectId=${tenant.projectId}`)
  await expect(page.getByRole("link", { name: "web@1.0.0" })).toBeVisible()
  await expect(page.getByRole("link", { name: "web@1.1.0" })).toBeVisible()
})
