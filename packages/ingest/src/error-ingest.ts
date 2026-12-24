import { describe, eventColumns, getGrouping, GroupingResultSchema } from "@watchpost/events"
import type { ProjectEvent } from "@watchpost/events/interfaces"
import type { StoreError } from "@watchpost/eventstore/service"
import type { UnavailableError } from "@watchpost/failure"
import type { IngestError } from "@watchpost/inbox/service"
import { TxDb, atDecode, lockEventLink } from "@watchpost/postgres"
import type { TraceStoreError } from "@watchpost/traces/service"
import { Effect, Option, Schema } from "effect"
import { Digest } from "effect/crypto"

import {
  confirmLease,
  linkIssueRelease,
  textEncoder,
  type IngestDeps,
  type LeaseLost,
  type SaveOptions,
  type SaveResult,
} from "./ingest-context.ts"

const encodeGrouping = Schema.encodeEffect(Schema.fromJsonString(GroupingResultSchema))

export const saveErrorEvent = Effect.fnUntraced(function* (
  deps: IngestDeps,
  event: ProjectEvent,
  options: SaveOptions,
) {
  const { event: data, project_id: projectId } = event
  const complete = confirmLease(options.complete)
  const { title, location } = describe(data)
  const grouping = getGrouping(data)
  const serialized = yield* encodeGrouping(grouping).pipe(atDecode)
  const [hash, compressedRaw] = yield* Effect.all(
    [
      deps.digest.digestHex(Digest.sha256, textEncoder.encode(serialized)),
      deps.events.compressBody(event.raw),
    ],
    { concurrency: 2 },
  )
  const environment = Option.fromUndefinedOr(data.environment)

  return yield* deps.database
    .transaction(
      Effect.gen(function* () {
        const release = yield* Option.match(Option.fromUndefinedOr(data.release), {
          onNone: () => Effect.succeedNone,
          onSome: (version) =>
            deps.releases.ensure({ projectId, version, environment, timestamp: data.timestamp }),
        })
        const { issueId, isNew } = yield* deps.issues.record({
          projectId,
          release: Option.map(release, ({ createdAt }) => ({ createdAt })),
          type: data.type,
          hash,
          strategy: grouping.strategy,
          eventId: data.event_id,
          title,
          location,
          level: Option.fromUndefinedOr(data.level),
          timestamp: data.timestamp,
          environment,
          userKey: eventColumns(event.raw).user,
        })
        yield* linkIssueRelease(
          deps,
          projectId,
          issueId,
          isNew,
          release,
          environment,
          data.timestamp,
        )
        yield* lockEventLink(yield* TxDb, projectId, data.event_id)
        yield* deps.events.insert(event, {
          issueId,
          receivedAt: options.receivedAt,
          configRevision: options.configRevision,
          title,
          location,
          grouping: { ...grouping, hash },
          compressedRaw,
        })
        yield* deps.attachments.attachIssue(projectId, data.event_id, issueId)
        yield* deps.feedback.attachIssue(projectId, data.event_id, issueId, environment)
        yield* complete
        return { kind: "stored", eventId: data.event_id, issueId } as const
      }),
    )
    .pipe(
      Effect.catchTag(
        "DuplicateEvent",
        (
          error,
        ): Effect.Effect<
          SaveResult,
          StoreError | TraceStoreError | IngestError | UnavailableError | LeaseLost
        > =>
          deps.database.transaction(
            Effect.gen(function* () {
              yield* deps.events.writeBody(event, options.receivedAt, compressedRaw)
              yield* complete
              return { kind: "duplicate", eventId: error.eventId } as const
            }),
          ),
      ),
      Effect.catchTag("LeaseLost", () =>
        Effect.succeed<SaveResult>({ kind: "lease_lost", eventId: data.event_id }),
      ),
    )
})
