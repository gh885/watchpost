import type {
  Event,
  EventId,
  EventType,
  Level,
  Message,
  ProjectEvent,
  User,
} from "@watchpost/events"
import type { ProjectId } from "@watchpost/wire"

import { projectId as defaultProjectId } from "./ids.ts"

const DEFAULT_PROJECT_ID = defaultProjectId("00000000-0000-4000-8000-000000000001")

export type ProjectEventInput = {
  readonly projectId?: ProjectId
  readonly eventId: EventId
  readonly timestamp: number
  readonly type?: EventType
  readonly level?: Level
  readonly environment?: string
  readonly release?: string
  readonly user?: User
  readonly message?: string | Message
  readonly exception?: Event["exception"]
  readonly extraRaw?: Readonly<Record<string, unknown>>
}

export const makeProjectEvent = (input: ProjectEventInput): ProjectEvent => {
  const event: { -readonly [K in keyof Event]: Event[K] } = {
    type: input.type ?? "error",
    event_id: input.eventId,
    timestamp: input.timestamp,
    level: input.level ?? "error",
  }
  if (input.environment !== undefined) event.environment = input.environment
  if (input.release !== undefined) event.release = input.release
  if (input.user !== undefined) event.user = input.user
  if (input.exception !== undefined) event.exception = input.exception
  if (input.message !== undefined) {
    event.message = typeof input.message === "string" ? { formatted: input.message } : input.message
  }
  return {
    project_id: input.projectId ?? DEFAULT_PROJECT_ID,
    event,
    raw: { ...event, ...input.extraRaw },
  }
}
