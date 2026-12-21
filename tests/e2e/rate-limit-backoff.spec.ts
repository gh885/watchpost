import { expect, openTargetPage, signInConsole, test, waitForEventStored } from "./fixtures.ts"

test("浏览器跨源超额收到 429 与 X-Sentry-Rate-Limits 后 SDK 自动退避且用量页同源展示", async ({
  page,
  context,
  env,
}) => {
  const tenant = await env.provisionTenant({ projectSlug: "quota-web", eventQuotaPerHour: 1 })

  let networkEventEnvelopeRequests = 0
  const exposedHeadersSeen: string[] = []
  const target = await openTargetPage(
    context,
    env.targetApp.url,
    { dsn: tenant.dsn, release: "quota-web@1.0.0", environment: "production" },
    (appPage) => {
      appPage.on("request", (request) => {
        if (
          request.url().startsWith(env.relayUrl) &&
          request.url().includes("/envelope/") &&
          (request.postData() ?? "").includes('"type":"event"')
        ) {
          networkEventEnvelopeRequests += 1
        }
      })
      appPage.on("response", (response) => {
        if (response.url().startsWith(env.relayUrl) && response.status() === 429) {
          const exposed = response.headers()["access-control-expose-headers"]
          if (exposed !== undefined) exposedHeadersSeen.push(exposed.toLowerCase())
        }
      })
    },
  )

  let thirdRequests = 0
  let requestsBeforeThird = 0
  try {
    const first = await target.captureWithFetchProbe("quota-event-accepted")
    expect(first.requests).toHaveLength(1)
    expect(first.requests[0]?.status).toBe(200)
    await waitForEventStored(env.apiUrl, tenant, first.eventId)

    const second = await target.captureWithFetchProbe("quota-event-rate-limited")
    expect(second.requests).toHaveLength(1)
    expect(second.requests[0]?.status).toBe(429)
    expect(second.requests[0]?.rateLimits).toMatch(/^\d+:error:project:quota_exceeded$/u)
    expect(exposedHeadersSeen.some((header) => header.includes("x-sentry-rate-limits"))).toBe(true)

    requestsBeforeThird = networkEventEnvelopeRequests
    const third = await target.captureWithFetchProbe("quota-event-backed-off-by-sdk")
    thirdRequests = third.requests.length
  } finally {
    await target.page.close()
  }

  expect(thirdRequests).toBe(0)
  expect(networkEventEnvelopeRequests).toBe(requestsBeforeThird)

  await signInConsole(page, env.consoleUrl, tenant)
  await page.goto(`${env.consoleUrl}/settings/organization/stats`)

  const projectRow = page.getByRole("row", { name: /quota-web/u })
  await expect(projectRow).toBeVisible()
  const cells = projectRow.getByRole("cell")
  await expect(cells.nth(1)).toHaveText("2")
  await expect(cells.nth(2)).toHaveText("1")
  await expect(cells.nth(3)).toHaveText("0")
  await expect(cells.nth(4)).toHaveText("1")
  await expect(cells.nth(5)).toHaveText("0")
})
