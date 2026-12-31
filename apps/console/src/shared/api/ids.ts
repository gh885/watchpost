import {
  CronMonitorIdSchema,
  EventIdSchema,
  IssueIdSchema,
  OrganizationIdSchema,
  ProjectIdSchema,
  SpanIdSchema,
  TeamIdSchema,
  TraceIdSchema,
  UptimeMonitorIdSchema,
} from "@watchpost/contract"
import { Option, Schema } from "effect"

export const decodeOrganizationId = Schema.decodeSync(OrganizationIdSchema)
export const decodeTeamId = Schema.decodeSync(TeamIdSchema)
export const decodeSpanIdOption = Schema.decodeUnknownOption(SpanIdSchema)
export const decodeTraceIdOption = Schema.decodeUnknownOption(TraceIdSchema)

const parseId = <A>(decode: (value: string) => Option.Option<A>, value: string): A | false =>
  Option.getOrElse(decode(value), () => false)

export const parseProjectId = (value: string) =>
  parseId(Schema.decodeUnknownOption(ProjectIdSchema), value)
export const parseIssueId = (value: string) =>
  parseId(Schema.decodeUnknownOption(IssueIdSchema), value)
export const parseEventId = (value: string) =>
  parseId(Schema.decodeUnknownOption(EventIdSchema), value)
export const parseTraceId = (value: string) => parseId(decodeTraceIdOption, value)
export const parseCronMonitorId = (value: string) =>
  parseId(Schema.decodeUnknownOption(CronMonitorIdSchema), value)
export const parseUptimeMonitorId = (value: string) =>
  parseId(Schema.decodeUnknownOption(UptimeMonitorIdSchema), value)

export const parseIssueIdParam = (value: string) => {
  const issueId = parseIssueId(value)
  return issueId === false ? false : { issueId }
}
export const parseEventIdParam = (value: string) => {
  const eventId = parseEventId(value)
  return eventId === false ? false : { eventId }
}
export const parseTraceIdParam = (value: string) => {
  const traceId = parseTraceId(value)
  return traceId === false ? false : { traceId }
}
export const parseCronMonitorIdParam = (value: string) => {
  const monitorId = parseCronMonitorId(value)
  return monitorId === false ? false : { monitorId }
}
export const parseUptimeMonitorIdParam = (value: string) => {
  const monitorId = parseUptimeMonitorId(value)
  return monitorId === false ? false : { monitorId }
}
