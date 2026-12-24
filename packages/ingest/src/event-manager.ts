import { type ArtifactError, ArtifactStore } from "@watchpost/artifacts/service"
import { normalize } from "@watchpost/events"
import { ProjectEventSchema, type ProjectEvent } from "@watchpost/events/interfaces"
import {
  AttachmentStore,
  EventStore,
  UserFeedbackStore,
  type StoreError,
} from "@watchpost/eventstore/service"
import type { UnavailableError } from "@watchpost/failure"
import type { IngestError } from "@watchpost/inbox/service"
import { IssueStore, type IssueError } from "@watchpost/issues/service"
import { Database, atDecode } from "@watchpost/postgres"
import { ReleaseStore, type ReleaseError } from "@watchpost/releases/service"
import { TraceStore, type TraceStoreError } from "@watchpost/traces/service"
import { Context, Effect, Layer, Option, Schema } from "effect"
import { Digest } from "effect/crypto"

import { saveErrorEvent } from "./error-ingest.ts"
import type { SaveOptions, SaveResult } from "./ingest-context.ts"
import { symbolicateEvent } from "./symbolicate-event.ts"
import { makeSymbolicationCache } from "./symbolication/cache.ts"
import { saveTransaction } from "./transaction-ingest.ts"

export type { SaveOptions, SaveResult }

const decodeProjectEvent = Schema.decodeEffect(ProjectEventSchema)

export class EventManager extends Context.Service<
  EventManager,
  {
    readonly save: (
      event: ProjectEvent,
      options: SaveOptions,
    ) => Effect.Effect<
      SaveResult,
      | StoreError
      | IssueError
      | ArtifactError
      | ReleaseError
      | TraceStoreError
      | UnavailableError
      | IngestError
    >
  }
>()("watchpost/event-manager/EventManager") {
  static readonly layer = Layer.effect(
    EventManager,
    Effect.gen(function* () {
      const events = yield* EventStore
      const attachments = yield* AttachmentStore
      const feedback = yield* UserFeedbackStore
      const artifacts = yield* ArtifactStore
      const issues = yield* IssueStore
      const releases = yield* ReleaseStore
      const traces = yield* TraceStore
      const database = yield* Database
      const digest = yield* Digest.Digest
      const symbolicationCache = yield* makeSymbolicationCache(artifacts)
      const deps = { events, attachments, feedback, issues, releases, traces, database, digest }

      const save = Effect.fn("EventManager.save")(function* (
        input: ProjectEvent,
        options: SaveOptions,
      ) {
        const symbolicated = yield* symbolicateEvent(input, options.projectRoot, symbolicationCache)
        const event = yield* decodeProjectEvent(
          normalize(symbolicated, {
            now: options.receivedAt,
            projectRoot: options.projectRoot,
            ingress: Option.none(),
          }),
        ).pipe(atDecode)
        if (event.event.type === "transaction") {
          return yield* saveTransaction(deps, event, options)
        }
        return yield* saveErrorEvent(deps, event, options)
      })

      return EventManager.of({ save })
    }),
  )
}
