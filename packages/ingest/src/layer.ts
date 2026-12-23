import { artifactStoreLayer } from "@watchpost/artifacts/db"
import {
  attachmentStoreLayer,
  eventStoreLayer,
  userFeedbackStoreLayer,
} from "@watchpost/eventstore/db"
import { events } from "@watchpost/eventstore/db/schema"
import { issueStoreLayer } from "@watchpost/issues/db"
import { releaseStoreLayer } from "@watchpost/releases/db"
import { webCryptoLayer } from "@watchpost/runtime/runtime"
import { traceStoreLayer } from "@watchpost/traces/db"
import { Layer } from "effect"

export const eventManagerStoresLayer = (options: { readonly artifactsRetentionDays: number }) =>
  Layer.provideMerge(
    Layer.mergeAll(
      eventStoreLayer,
      attachmentStoreLayer,
      userFeedbackStoreLayer,
      issueStoreLayer(events),
      releaseStoreLayer,
      artifactStoreLayer({ retentionDays: options.artifactsRetentionDays }),
      traceStoreLayer,
    ),
    webCryptoLayer,
  )
