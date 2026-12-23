import type { ProjectEvent } from "@watchpost/events/interfaces"
import type { AttachmentStore, EventStore, UserFeedbackStore } from "@watchpost/eventstore/service"
import type { IngestError } from "@watchpost/inbox/service"
import type { IssueStore } from "@watchpost/issues/service"
import type { Database, TxDb } from "@watchpost/postgres"
import type { ReleaseStore } from "@watchpost/releases/service"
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

export class LeaseLost extends Schema.TaggedError<LeaseLost, { readonly brand: unique symbol }>()(
  "LeaseLost",
  {},
) {}

export const confirmLease = (complete: Option.Option<Effect.Effect<boolean, IngestError, TxDb>>) =>
  Option.match(complete, {
    onNone: () => Effect.void,
    onSome: (effect) =>
      Effect.flatMap(effect, (settled) => (settled ? Effect.void : Effect.fail(new LeaseLost()))),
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
