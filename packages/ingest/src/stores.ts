import { ArtifactStore } from "@watchpost/artifacts/db"
import { AttachmentStore, EventStore, UserFeedbackStore, events } from "@watchpost/eventstore/db"
import { IssueStore } from "@watchpost/issues/db"
import { ReleaseStore } from "@watchpost/releases/db"
import { TraceStore } from "@watchpost/traces/db"
import { Layer } from "effect"

export const eventManagerStoresLayer = (options: { readonly artifactsRetentionDays: number }) =>
  Layer.mergeAll(
    EventStore.layer,
    AttachmentStore.layer,
    UserFeedbackStore.layer,
    IssueStore.layer(events),
    ReleaseStore.layer,
    ArtifactStore.layer({ retentionDays: options.artifactsRetentionDays }),
    TraceStore.layer,
  )
