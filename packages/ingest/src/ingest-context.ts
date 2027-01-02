import type { DuplicateEvent, ProjectEvent } from "@watchpost/events"
import type { EventStore, StoreError } from "@watchpost/eventstore/db"
import type { IssueError, IssueStore } from "@watchpost/issues/db"
import { type Database, type Db, TxDb, lockEventLink } from "@watchpost/postgres"
import type { ReleaseError, ReleaseStore } from "@watchpost/releases/db"
import type { TraceStoreError } from "@watchpost/traces/db"
import { Effect, Option } from "effect"
import type { Digest } from "effect/crypto"

import { commitIngest, type IngestCompletion } from "./commit-ingest.ts"

export type SaveOptions = {
  readonly receivedAt: number
  readonly configRevision: number
  readonly complete: IngestCompletion
  readonly projectRoot: Option.Option<string>
}

export type EventWrite =
  | { readonly kind: "stored"; readonly issueId: string }
  | { readonly kind: "transaction" }

export type SaveResult = { readonly eventId: string } & (
  | EventWrite
  | { readonly kind: "duplicate" }
  | { readonly kind: "project_disabled" }
  | { readonly kind: "lease_lost" }
)

export const commitEvent = Effect.fnUntraced(function* (
  deps: IngestDeps,
  event: ProjectEvent,
  options: SaveOptions,
  compressedRaw: Uint8Array,
  write: Effect.Effect<
    EventWrite,
    StoreError | IssueError | TraceStoreError | ReleaseError | DuplicateEvent,
    Db | TxDb
  >,
) {
  const eventId = event.event.event_id
  const lock = Effect.flatMap(TxDb, (tx) => lockEventLink(tx, event.project_id, eventId))
  const commit = <A, E>(body: Effect.Effect<A, E, Db | TxDb>) =>
    commitIngest(deps.database, event.project_id, options.complete, Effect.andThen(lock, body))
  const result = yield* commit(write).pipe(
    Effect.catchTag("DuplicateEvent", () =>
      commit(
        deps.events
          .restoreBody(event, compressedRaw)
          .pipe(Effect.as({ kind: "duplicate" } as const)),
      ),
    ),
  )
  return { ...result, eventId }
})

export const textEncoder = new TextEncoder()

export interface IngestDeps {
  readonly events: EventStore["Service"]
  readonly issues: IssueStore["Service"]
  readonly releases: ReleaseStore["Service"]
  readonly database: Database["Service"]
  readonly digest: Digest.Digest["Service"]
}

export const linkIssueRelease = (
  deps: Pick<IngestDeps, "issues" | "releases">,
  projectId: ProjectEvent["project_id"],
  hashId: Parameters<IssueStore["Service"]["recordRelease"]>[0]["hashId"],
  isNew: boolean,
  release: Option.Option<{
    readonly id: Parameters<ReleaseStore["Service"]["markNewIssue"]>[0]["releaseId"]
    readonly createdAt: number
  }>,
  environment: Option.Option<string>,
  timestamp: number,
) =>
  Option.match(release, {
    onNone: () => Effect.void,
    onSome: ({ id }) =>
      Effect.gen(function* () {
        yield* deps.issues.recordRelease({
          hashId,
          releaseId: id,
          environment: Option.getOrElse(environment, () => ""),
          timestamp,
        })
        if (isNew) {
          yield* deps.releases.markNewIssue({
            projectId,
            releaseId: id,
            environment,
            timestamp,
          })
        }
      }),
  })
