import { EventIdSchema, type EventId } from "@watchpost/events"
import { IssueIdSchema, ProjectIdSchema, type IssueId, type ProjectId } from "@watchpost/wire"

import { makeDecoder } from "./effect.ts"

const decodeProjectId = makeDecoder(ProjectIdSchema)
const decodeEventId = makeDecoder(EventIdSchema)
const decodeIssueId = makeDecoder(IssueIdSchema)

export const projectId = (raw: string): ProjectId => decodeProjectId(raw)

export const eventId = (index: number): EventId =>
  decodeEventId(index.toString(16).padStart(32, "0"))

export const issueId = (index: number): IssueId =>
  decodeIssueId(`019845e1-682f-4b02-a706-${index.toString(16).padStart(12, "0")}`)
