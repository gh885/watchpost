import { expect, signInConsole, test, waitForEventStored } from "./fixtures.ts"

type ProbeRequest = {
  readonly url: string
  readonly status: number
  readonly rateLimits: string | null
  readonly retryAfter: string | null
}

type ProbeResult = {
  readonly eventId: string
  readonly requests: readonly ProbeRequest[]
}

type TargetWindow = Window & {
  readonly watchpostTarget?: {
    readonly init: (config: {
      readonly dsn: string
      readonly release: string
      readonly environment: string
    }) => void
    readonly captureWithFetchProbe: (message: string) => Promise<ProbeResult>
  }
}

test("浏览器跨源超额收到 429 与 X-Sentry-Rate-Limits 后 SDK 自动退避且用量页同源展示", async ({
  page,
  context,
  env,
}) => {
  const tenant = await env.provisionTenant({
    projectSlug: "quota-web",
    eventQuotaPerHour: 1,
  })

  const appPage = await context.newPage()
  let networkEventEnvelopeRequests = 0
  const exposedHeadersSeen: string[] = []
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

  await appPage.goto(env.targetApp.url)
  await appPage.evaluate(
    ({ dsn }) => {
      const target = (window as TargetWindow).watchpostTarget
      if (target === undefined) throw new Error("目标页未加载 watchpostTarget")
      target.init({ dsn, release: "quota-web@1.0.0", environment: "production" })
    },
    { dsn: tenant.dsn },
  )

  const first = await appPage.evaluate(async () => {
    const target = (window as TargetWindow).watchpostTarget
    if (target === undefined) throw new Error("目标页未加载 watchpostTarget")
    return target.captureWithFetchProbe("quota-event-accepted")
  })
  expect(first.requests).toHaveLength(1)
  expect(first.requests[0]?.status).toBe(200)
  await waitForEventStored(env.apiUrl, tenant, first.eventId)

  const second = await appPage.evaluate(async () => {
    const target = (window as TargetWindow).watchpostTarget
    if (target === undefined) throw new Error("目标页未加载 watchpostTarget")
    return target.captureWithFetchProbe("quota-event-rate-limited")
  })
  expect(second.requests).toHaveLength(1)
  expect(second.requests[0]?.status).toBe(429)
  expect(second.requests[0]?.rateLimits).toMatch(/^\d+:error:project:quota_exceeded$/u)
  expect(exposedHeadersSeen.some((header) => header.includes("x-sentry-rate-limits"))).toBe(true)

  const requestsBeforeThird = networkEventEnvelopeRequests
  const third = await appPage.evaluate(async () => {
    const target = (window as TargetWindow).watchpostTarget
    if (target === undefined) throw new Error("目标页未加载 watchpostTarget")
    return target.captureWithFetchProbe("quota-event-backed-off-by-sdk")
  })
  await appPage.close()

  expect(third.requests).toHaveLength(0)
  expect(networkEventEnvelopeRequests).toBe(requestsBeforeThird)

  await signInConsole(page, env.consoleUrl, tenant)
  await page.goto(`${env.consoleUrl}/settings/organization/stats`)

  const projectRow = page.getByRole("row", { name: /quota-web/u })
  await expect(projectRow).toBeVisible()
  const cells = projectRow.getByRole("cell")
  await expect(cells.nth(1)).toHaveText("2")
  await expect(cells.nth(2)).toHaveText("1")
  await expect(cells.nth(3)).toHaveText("1")
})
