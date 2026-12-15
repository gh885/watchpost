import { type ArtifactError, ArtifactStore } from "@watchpost/artifacts/service"
import { describe, getGrouping, GroupingResultSchema, normalize } from "@watchpost/events"
import { ProjectEventSchema, type ProjectEvent } from "@watchpost/events/interfaces"
import { EventStore, type StoreError } from "@watchpost/eventstore/service"
import type { UnavailableError } from "@watchpost/failure"
import type { IngestError } from "@watchpost/inbox/service"
import { IssueStore, type IssueError } from "@watchpost/issues/service"
import { Database, type Db, atDecode } from "@watchpost/postgres"
import { ReleaseStore, type ReleaseError } from "@watchpost/releases/service"
import { Context, Effect, Layer, Option, Schema } from "effect"
import { Digest } from "effect/crypto"

import { symbolicateEvent } from "./symbolication.ts"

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
    ) => Effect.Effect<
      SaveResult,
      StoreError | IssueError | ArtifactError | ReleaseError | UnavailableError | IngestError
    >
  }
>()("watchpost/event-manager/EventManager") {
  static readonly layer = Layer.effect(
    EventManager,
    Effect.gen(function* () {
      const events = yield* EventStore
      const artifacts = yield* ArtifactStore
      const issues = yield* IssueStore
      const releases = yield* ReleaseStore
      const database = yield* Database
      const digest = yield* Digest.Digest

      const save = Effect.fn("EventManager.save")(function* (
        input: ProjectEvent,
        options: SaveOptions,
      ) {
        const symbolicated = yield* symbolicateEvent(input).pipe(
          Effect.provideService(ArtifactStore, artifacts),
        )
        const event = yield* Schema.decodeEffect(ProjectEventSchema)(
          normalize(symbolicated, {
            now: options.receivedAt,
            projectRoot: options.projectRoot,
          }),
        ).pipe(atDecode)
        const descriptor = describe(event.event)
        const grouping = getGrouping(event.event)
        const serialized = yield* Schema.encodeEffect(Schema.fromJsonString(GroupingResultSchema))(
          grouping,
        ).pipe(atDecode)
        const hash = yield* digest.digestHex(Digest.sha256, new TextEncoder().encode(serialized))

        return yield* database
          .transaction(
            Effect.gen(function* () {
              const release = yield* Option.match(Option.fromUndefinedOr(event.event.release), {
                onNone: () => Effect.succeedNone,
                onSome: (version) =>
                  releases.ensure({
                    projectId: event.project_id,
                    version,
                    environment: Option.fromUndefinedOr(event.event.environment),
                    timestamp: event.event.timestamp,
                  }),
              })
              const recorded = yield* issues.record({
                projectId: event.project_id,
                release: Option.map(release, (value) => ({ createdAt: value.createdAt })),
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
              const environment = Option.fromUndefinedOr(event.event.environment)
              yield* Option.match(release, {
                onNone: () => Effect.void,
                onSome: (ensured) =>
                  issues.recordRelease({
                    issueId,
                    releaseId: ensured.id,
                    environment: Option.getOrElse(environment, () => ""),
                    timestamp: event.event.timestamp,
                  }),
              })
              yield* Option.match(release, {
                onNone: () => Effect.void,
                onSome: (ensured) =>
                  recorded.isNew
                    ? releases.markNewIssue({
                        projectId: event.project_id,
                        releaseId: ensured.id,
                        environment,
                        timestamp: event.event.timestamp,
                      })
                    : Effect.void,
              })
              yield* events.insert(event, {
                issueId,
                receivedAt: options.receivedAt,
                configRevision: options.configRevision,
                title: descriptor.title,
                location: descriptor.location,
                grouping: { ...grouping, hash },
              })
              yield* Option.getOrElse(options.complete, () => Effect.void)
              return { kind: "stored", eventId: event.event.event_id, issueId } as const
            }),
          )
          .pipe(
            Effect.catchTag(
              "DuplicateEvent",
              (error): Effect.Effect<SaveResult, StoreError | IngestError | UnavailableError> =>
                database.transaction(
                  Effect.gen(function* () {
                    yield* events.writeBody(event, options.receivedAt)
                    yield* Option.getOrElse(options.complete, () => Effect.void)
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
