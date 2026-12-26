import { CronScheduleSchema, type CronMonitor, type ProjectId } from "@watchpost/contract"

export const buildSdkSnippet = (monitor: CronMonitor, dsn: string): string => {
  const scheduleBlock = CronScheduleSchema.match(monitor.config.schedule, {
    crontab: ({ value }) => `{ type: "crontab", value: ${JSON.stringify(value)} }`,
    interval: ({ value, unit }) =>
      `{ type: "interval", value: ${value}, unit: ${JSON.stringify(unit)} }`,
  })

  return [
    `import * as Sentry from "@sentry/node"`,
    ``,
    `Sentry.init({ dsn: ${JSON.stringify(dsn)}, environment: "production" })`,
    ``,
    `await Sentry.withMonitor(`,
    `  ${JSON.stringify(monitor.slug)},`,
    `  async () => {`,
    `    // run scheduled job`,
    `  },`,
    `  {`,
    `    schedule: ${scheduleBlock},`,
    `    checkinMargin: ${monitor.config.checkin_margin},`,
    `    maxRuntime: ${monitor.config.max_runtime},`,
    `    timezone: ${JSON.stringify(monitor.config.timezone)},`,
    `  },`,
    `)`,
  ].join("\n")
}

export const buildCurlSnippet = (
  monitor: CronMonitor,
  projectId: ProjectId,
  dsn: string,
): string => {
  let origin: string
  let publicKey = "<SENTRY_KEY>"
  try {
    const parsed = new URL(dsn)
    origin = `${parsed.protocol}//${parsed.host}`
    if (parsed.username !== "") publicKey = parsed.username
  } catch {
    origin = "http://localhost:4400"
  }
  const url = `${origin}/api/${projectId}/crons/${monitor.slug}/checkin`
  return [
    `curl -sS -X POST "${url}" \\`,
    `  -H "Content-Type: application/json" \\`,
    `  -H "X-Sentry-Auth: Sentry sentry_version=7, sentry_key=${publicKey}" \\`,
    `  -d '{"status":"ok","environment":"production"}'`,
  ].join("\n")
}
