export const hourlyMonitorDraft = (name = "Nightly Backup", slug = "nightly-backup") => ({
  name,
  slug,
  config: {
    schedule: { type: "interval", value: 1, unit: "hour" } as const,
    timezone: "UTC",
    checkin_margin: 1,
    max_runtime: 30,
    failure_issue_threshold: 1,
    recovery_threshold: 1,
  },
})
