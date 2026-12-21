import { type ArtifactError, ArtifactStore } from "@watchpost/artifacts/service"
import {
  describe,
  eventColumns,
  getGrouping,
  GroupingResultSchema,
  normalize,
} from "@watchpost/events"
import { ProjectEventSchema, type ProjectEvent } from "@watchpost/events/interfaces"
import { EventStore, type StoreError } from "@watchpost/eventstore/service"
import type { UnavailableError } from "@watchpost/failure"
import type { IngestError } from "@watchpost/inbox/service"
import { IssueStore, type IssueError } from "@watchpost/issues/service"
import { Database, type Db, atDecode } from "@watchpost/postgres"
import { ReleaseStore, type ReleaseError } from "@watchpost/releases/service"
import { PERFORMANCE_GROUPING_STRATEGY, detectPerformanceProblems } from "@watchpost/traces"
import { TraceStore, type TraceStoreError } from "@watchpost/traces/service"
import { Context, Effect, Layer, Option, Schema } from "effect"
import { Digest } from "effect/crypto"

import { symbolicateEvent } from "./symbolication.ts"

export type SaveOptions = {
  readonly receivedAt: number
  readonly configRevision: number
  readonly complete: Option.Option<Effect.Effect<boolean, IngestError, Db>>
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

const confirmLease = (complete: Option.Option<Effect.Effect<boolean, IngestError, Db>>) =>
  Option.match(complete, {
    onNone: () => Effect.void,
    onSome: (effect) =>
      Effect.flatMap(effect, (settled) => (settled ? Effect.void : Effect.fail(new LeaseLost()))),
  })

const decodeProjectEvent = Schema.decodeEffect(ProjectEventSchema)
const encodeGrouping = Schema.encodeEffect(Schema.fromJsonString(GroupingResultSchema))
const textEncoder = new TextEncoder()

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
      const artifacts = yield* ArtifactStore
      const issues = yield* IssueStore
      const releases = yield* ReleaseStore
      const traces = yield* TraceStore
      const database = yield* Database
      const digest = yield* Digest.Digest

      const linkIssueRelease = (
        projectId: ProjectEvent["project_id"],
        issueId: Parameters<typeof issues.recordRelease>[0]["issueId"],
        isNew: boolean,
        release: Option.Option<{
          readonly id: Parameters<typeof releases.markNewIssue>[0]["releaseId"]
          readonly createdAt: number
        }>,
        environment: Option.Option<string>,
        timestamp: number,
      ) =>
        Option.match(release, {
          onNone: () => Effect.void,
          onSome: ({ id }) =>
            Effect.gen(function* () {
              yield* issues.recordRelease({
                issueId,
                releaseId: id,
                environment: Option.getOrElse(environment, () => ""),
                timestamp,
              })
              if (isNew) {
                yield* releases.markNewIssue({
                  projectId,
                  releaseId: id,
                  environment,
                  timestamp,
                })
              }
            }),
        })

      const save = Effect.fn("EventManager.save")(function* (
        input: ProjectEvent,
        options: SaveOptions,
      ) {
        const symbolicated = yield* symbolicateEvent(input).pipe(
          Effect.provideService(ArtifactStore, artifacts),
        )
        const event = yield* decodeProjectEvent(
          normalize(symbolicated, { now: options.receivedAt, projectRoot: options.projectRoot }),
        ).pipe(atDecode)
        const { event: data, project_id: projectId } = event
        const complete = confirmLease(options.complete)
        if (data.type === "transaction") {
          const problems = detectPerformanceProblems(data, event.raw)
          const problemHashes = yield* Effect.forEach(
            problems,
            (problem) =>
              digest.digestHex(
                Digest.sha256,
                textEncoder.encode(`${problem.type}:${problem.fingerprint}`),
              ),
            { concurrency: 1 },
          )
          const userKey = eventColumns(event.raw).user
          return yield* database
            .transaction(
              Effect.gen(function* () {
                const result = yield* traces.recordTransaction({
                  projectId,
                  event: data,
                  raw: event.raw,
                  receivedAt: options.receivedAt,
                })
                yield* events.writeBody(event, options.receivedAt)
                if (result.created) {
                  const environment = Option.fromUndefinedOr(data.environment)
                  const releaseVersion = Option.fromUndefinedOr(data.release)
                  const release = yield* Option.match(releaseVersion, {
                    onNone: () => Effect.succeedNone,
                    onSome: (version) =>
                      releases.ensure({
                        projectId,
                        version,
                        environment,
                        timestamp: data.timestamp,
                      }),
                  })
                  for (const [index, problem] of problems.entries()) {
                    const hash = problemHashes[index]
                    if (hash === undefined) continue
                    const { issueId, isNew } = yield* issues.record({
                      projectId,
                      release: Option.map(release, ({ createdAt }) => ({ createdAt })),
                      type: "transaction",
                      issueCategory: "performance",
                      issueType: problem.type,
                      hash,
                      strategy: PERFORMANCE_GROUPING_STRATEGY,
                      eventId: data.event_id,
                      title: problem.title,
                      location: Option.none(),
                      level: Option.some("info"),
                      timestamp: data.timestamp,
                      userKey,
                    })
                    yield* issues.recordOccurrence({
                      projectId,
                      issueId,
                      eventId: data.event_id,
                      traceId: result.traceId,
                      issueType: problem.type,
                      subtitle: problem.subtitle,
                      evidenceData: problem.evidenceData,
                      evidenceDisplay: problem.evidenceDisplay,
                      environment,
                      release: releaseVersion,
                      userKey,
                      timestamp: data.timestamp,
                      receivedAt: options.receivedAt,
                    })
                    yield* linkIssueRelease(
                      projectId,
                      issueId,
                      isNew,
                      release,
                      environment,
                      data.timestamp,
                    )
                  }
                }
                yield* complete
                return result.created
                  ? ({ kind: "transaction", eventId: data.event_id } as const)
                  : ({ kind: "duplicate", eventId: data.event_id } as const)
              }),
            )
            .pipe(
              Effect.catchTag("LeaseLost", () =>
                Effect.succeed<SaveResult>({ kind: "lease_lost", eventId: data.event_id }),
              ),
            )
        }
        const { title, location } = describe(data)
        const grouping = getGrouping(data)
        const serialized = yield* encodeGrouping(grouping).pipe(atDecode)
        const hash = yield* digest.digestHex(Digest.sha256, textEncoder.encode(serialized))
        const environment = Option.fromUndefinedOr(data.environment)

        return yield* database
          .transaction(
            Effect.gen(function* () {
              const release = yield* Option.match(Option.fromUndefinedOr(data.release), {
                onNone: () => Effect.succeedNone,
                onSome: (version) =>
                  releases.ensure({ projectId, version, environment, timestamp: data.timestamp }),
              })
              const { issueId, isNew } = yield* issues.record({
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
                userKey: eventColumns(event.raw).user,
              })
              yield* linkIssueRelease(
                projectId,
                issueId,
                isNew,
                release,
                environment,
                data.timestamp,
              )
              yield* events.insert(event, {
                issueId,
                receivedAt: options.receivedAt,
                configRevision: options.configRevision,
                title,
                location,
                grouping: { ...grouping, hash },
              })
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
                database.transaction(
                  Effect.gen(function* () {
                    yield* events.writeBody(event, options.receivedAt)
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

      return EventManager.of({ save })
    }),
  )
}
