import { ProjectEventSchema, type ProjectEvent } from "@watchpost/interfaces"
import { EventStore, StoreError } from "@watchpost/eventstore"
import { describe } from "@watchpost/eventtypes"
import { GroupingResultSchema, getGrouping } from "@watchpost/grouping"
import { Digest } from "effect/crypto"
import { normalize } from "@watchpost/ingest/normalize"
import { IssueStore, type IssueError } from "@watchpost/issues"
import { Database, type Db } from "@watchpost/postgres"
import { Context, Effect, Layer, Option, Schema } from "effect"
import type { SqlError } from "effect/sql/SqlError"
import type { IngestError } from "@watchpost/ingest"

export type SaveOptions = {
  readonly receivedAt: number
  readonly configRevision: number
  readonly complete: Option.Option<Effect.Effect<void, IngestError, Db>>
  readonly projectRoot: Option.Option<string>
}

export type SaveResult =
  | { readonly kind: "stored"; readonly eventId: string; readonly issueId: string }
  | { readonly kind: "duplicate"; readonly eventId: string }

export class EventManager extends Context.Service<
  EventManager,
  {
    readonly save: (
      event: ProjectEvent,
      options: SaveOptions,
    ) => Effect.Effect<SaveResult, StoreError | IssueError | SqlError | IngestError>
  }
>()("watchpost/event-manager/EventManager") {
  static readonly layer = Layer.effect(
    EventManager,
    Effect.gen(function* () {
      const events = yield* EventStore
      const issues = yield* IssueStore
      const database = yield* Database
      const digest = yield* Digest.Digest

      const save = Effect.fn("EventManager.save")(function* (
        input: ProjectEvent,
        options: SaveOptions,
      ) {
        const event = yield* Schema.decodeEffect(ProjectEventSchema)(
          normalize(input, {
            now: options.receivedAt,
            projectRoot: options.projectRoot,
          }),
        ).pipe(Effect.mapError((cause) => new StoreError({ code: "Corrupt", cause })))
        const descriptor = describe(event.event)
        const grouping = getGrouping(event.event)
        const serialized = yield* Schema.encodeEffect(Schema.fromJsonString(GroupingResultSchema))(
          grouping,
        ).pipe(Effect.mapError((cause) => new StoreError({ code: "Corrupt", cause })))
        const hash = yield* digest.digestHex(Digest.sha256, new TextEncoder().encode(serialized))

        return yield* database
          .transaction(
            Effect.gen(function* () {
              const recorded = yield* issues.record({
                projectId: event.project_id,
                type: event.event.type,
                hash,
                strategy: grouping.strategy,
                eventId: event.event.event_id,
                title: descriptor.title,
                location: descriptor.location,
                level: Option.fromUndefinedOr(event.event.level),
                timestamp: event.event.timestamp,
              })
              const issueId = recorded.issueId
              yield* events.insert(event, {
                issueId,
                receivedAt: options.receivedAt,
                configRevision: options.configRevision,
                title: descriptor.title,
                location: descriptor.location,
                grouping: { ...grouping, hash },
              })
              if (Option.isSome(options.complete)) yield* options.complete.value
              return { kind: "stored", eventId: event.event.event_id, issueId } as const
            }),
          )
          .pipe(
            Effect.catchTag(
              "DuplicateEvent",
              (error): Effect.Effect<SaveResult, StoreError | IngestError | SqlError> =>
                database.transaction(
                  Effect.gen(function* () {
                    if (Option.isSome(options.complete)) yield* options.complete.value
                    return { kind: "duplicate", eventId: error.eventId } as const
                  }),
                ),
            ),
          )
      })

      return EventManager.of({ save })
    }),
  )
}
