import type { DuplicateEvent, ProjectEvent } from "@watchpost/events"
import type {
  AttachmentStore,
  EventStore,
  StoreError,
  UserFeedbackStore,
} from "@watchpost/eventstore/db"
import type { IngestError } from "@watchpost/inbox/db"
import type { IssueError, IssueStore } from "@watchpost/issues/db"
import { type Database, type Db, TxDb, lockEventLink } from "@watchpost/postgres"
import type { ReleaseError, ReleaseStore } from "@watchpost/releases/db"
import type { TraceStoreError } from "@watchpost/traces/db"
import { Effect, Option, Schema } from "effect"
import type { Digest } from "effect/crypto"

export type SaveOptions = {
  readonly receivedAt: number
  readonly configRevision: number
  readonly complete: Option.Option<Effect.Effect<boolean, IngestError, TxDb>>
  readonly projectRoot: Option.Option<string>
}

export type SaveResult =
  | { readonly kind: "stored"; readonly eventId: string; readonly issueId: string }
  | { readonly kind: "transaction"; readonly eventId: string }
  | { readonly kind: "duplicate"; readonly eventId: string }
  | { readonly kind: "lease_lost"; readonly eventId: string }

class LeaseLost extends Schema.TaggedError<LeaseLost, { readonly brand: unique symbol }>()(
  "LeaseLost",
  {},
) {}

export const commitEvent = Effect.fnUntraced(function* (
  deps: IngestDeps,
  event: ProjectEvent,
  options: SaveOptions,
  compressedRaw: Uint8Array,
  write: Effect.Effect<
    Extract<SaveResult, { kind: "stored" | "transaction" }>,
    StoreError | IssueError | TraceStoreError | ReleaseError | DuplicateEvent,
    Db | TxDb
  >,
) {
  const eventId = event.event.event_id
  const complete = Option.match(options.complete, {
    onNone: () => Effect.void,
    onSome: (effect) =>
      Effect.flatMap(effect, (settled) => (settled ? Effect.void : Effect.fail(new LeaseLost()))),
  })
  const lock = Effect.flatMap(TxDb, (tx) => lockEventLink(tx, event.project_id, eventId))
  return yield* deps.database
    .transaction(
      lock.pipe(
        Effect.andThen(write),
        Effect.tap(() => complete),
      ),
    )
    .pipe(
      Effect.catchTag("DuplicateEvent", () =>
        deps.database.transaction(
          Effect.gen(function* () {
            yield* lock
            yield* deps.events.restoreBody(event, compressedRaw)
            yield* complete
            return { kind: "duplicate", eventId } as const
          }),
        ),
      ),
      Effect.catchTag("LeaseLost", () =>
        Effect.succeed<SaveResult>({ kind: "lease_lost", eventId }),
      ),
    )
})

export const textEncoder = new TextEncoder()

export interface IngestDeps {
  readonly events: EventStore["Service"]
  readonly attachments: AttachmentStore["Service"]
  readonly feedback: UserFeedbackStore["Service"]
  readonly issues: IssueStore["Service"]
  readonly releases: ReleaseStore["Service"]
  readonly database: Database["Service"]
  readonly digest: Digest.Digest["Service"]
}

export const linkIssueRelease = (
  deps: Pick<IngestDeps, "issues" | "releases">,
  projectId: ProjectEvent["project_id"],
  issueId: Parameters<IssueStore["Service"]["recordRelease"]>[0]["issueId"],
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
          issueId,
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
