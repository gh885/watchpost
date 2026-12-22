import {
  EventIdSchema,
  IssueIdSchema,
  OrganizationIdSchema,
  ProjectIdSchema,
  SpanIdSchema,
  TeamIdSchema,
  TraceIdSchema,
} from "@watchpost/contract"
import { Option, Schema } from "effect"

export const decodeProjectId = Schema.decodeSync(ProjectIdSchema)
export const decodeIssueId = Schema.decodeSync(IssueIdSchema)
export const decodeEventId = Schema.decodeSync(EventIdSchema)
export const decodeOrganizationId = Schema.decodeSync(OrganizationIdSchema)
export const decodeTeamId = Schema.decodeSync(TeamIdSchema)
export const decodeTraceId = Schema.decodeSync(TraceIdSchema)

const parseId = <A>(decode: (value: string) => Option.Option<A>, value: string): A | false =>
  Option.getOrElse(decode(value), () => false)

export const parseProjectId = (value: string) =>
  parseId(Schema.decodeUnknownOption(ProjectIdSchema), value)
export const parseIssueId = (value: string) =>
  parseId(Schema.decodeUnknownOption(IssueIdSchema), value)
export const parseEventId = (value: string) =>
  parseId(Schema.decodeUnknownOption(EventIdSchema), value)
export const parseSpanId = (value: string) =>
  parseId(Schema.decodeUnknownOption(SpanIdSchema), value)
export const parseTraceId = (value: string) =>
  parseId(Schema.decodeUnknownOption(TraceIdSchema), value)
