import type { EventId } from "@watchpost/events/interfaces"
import type { IssueId } from "@watchpost/issues"
import type { Db } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import type { Cursor, Page } from "@watchpost/wire"
import { Context, type Effect, type Option } from "effect"

import type { StoreError } from "../service.ts"
import type { AttachmentId, EventAttachment } from "./model.ts"

export type SaveAttachmentInput = {
  readonly projectId: ProjectId
  readonly eventId: EventId
  readonly issueId: Option.Option<IssueId>
  readonly name: string
  readonly type: string
  readonly contentType: Option.Option<string>
  readonly data: Uint8Array
  readonly receivedAt: number
}

export type DownloadedAttachment = {
  readonly attachment: EventAttachment
  readonly data: Uint8Array
}

export type ListIssueAttachmentsOptions = {
  readonly limit: number
  readonly cursor: Option.Option<Cursor>
}

/** @effect-expect-leaking Db */
export class AttachmentStore extends Context.Service<
  AttachmentStore,
  {
    readonly save: (input: SaveAttachmentInput) => Effect.Effect<EventAttachment, StoreError, Db>
    readonly attachIssue: (
      projectId: ProjectId,
      eventId: EventId,
      issueId: IssueId,
    ) => Effect.Effect<number, StoreError, Db>
    readonly listByEvent: (
      projectId: ProjectId,
      eventId: EventId,
    ) => Effect.Effect<readonly EventAttachment[], StoreError, Db>
    readonly listByIssue: (
      projectId: ProjectId,
      issueId: IssueId,
      options: ListIssueAttachmentsOptions,
    ) => Effect.Effect<Page<EventAttachment>, StoreError, Db>
    readonly countByIssue: (
      projectId: ProjectId,
      issueId: IssueId,
    ) => Effect.Effect<number, StoreError, Db>
    readonly get: (
      projectId: ProjectId,
      eventId: EventId,
      attachmentId: AttachmentId,
    ) => Effect.Effect<EventAttachment, StoreError, Db>
    readonly download: (
      projectId: ProjectId,
      eventId: EventId,
      attachmentId: AttachmentId,
    ) => Effect.Effect<DownloadedAttachment, StoreError, Db>
    readonly remove: (
      projectId: ProjectId,
      eventId: EventId,
      attachmentId: AttachmentId,
    ) => Effect.Effect<void, StoreError, Db>
    readonly prune: (before: Date, batchSize: number) => Effect.Effect<number, StoreError, Db>
  }
>()("watchpost/eventstore/AttachmentStore") {}
