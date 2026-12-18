import {
  EventIdSchema,
  IssueIdSchema,
  OrganizationIdSchema,
  ProjectIdSchema,
  TeamIdSchema,
  TraceIdSchema,
} from "@watchpost/contract"
import { Schema } from "effect"

export const decodeProjectId = Schema.decodeSync(ProjectIdSchema)
export const decodeIssueId = Schema.decodeSync(IssueIdSchema)
export const decodeEventId = Schema.decodeSync(EventIdSchema)
export const decodeOrganizationId = Schema.decodeSync(OrganizationIdSchema)
export const decodeTeamId = Schema.decodeSync(TeamIdSchema)
export const decodeTraceId = Schema.decodeSync(TraceIdSchema)
