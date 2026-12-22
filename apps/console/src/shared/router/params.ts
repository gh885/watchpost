import { EventIdSchema, IssueIdSchema, ProjectIdSchema, TraceIdSchema } from "@watchpost/contract"
import { Schema } from "effect"

export const isProjectId = (value: string): boolean => Schema.is(ProjectIdSchema)(value)
export const isIssueId = (value: string): boolean => Schema.is(IssueIdSchema)(value)
export const isEventId = (value: string): boolean => Schema.is(EventIdSchema)(value)
export const isTraceId = (value: string): boolean => Schema.is(TraceIdSchema)(value)
