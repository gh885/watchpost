import { ArtifactStore } from "@watchpost/artifacts/db"
import {
  attachmentStoreLayer,
  eventStoreLayer,
  userFeedbackStoreLayer,
} from "@watchpost/eventstore/db"
import { events } from "@watchpost/eventstore/db/schema"
import { issueStoreLayer } from "@watchpost/issues/db"
import { ReleaseStore } from "@watchpost/releases/db"
import { TraceStore } from "@watchpost/traces/db"
import { Layer } from "effect"

export const eventManagerStoresLayer = (options: { readonly artifactsRetentionDays: number }) =>
  Layer.mergeAll(
    eventStoreLayer,
    attachmentStoreLayer,
    userFeedbackStoreLayer,
    issueStoreLayer(events),
    ReleaseStore.layer,
    ArtifactStore.layer({ retentionDays: options.artifactsRetentionDays }),
    TraceStore.layer,
  )
