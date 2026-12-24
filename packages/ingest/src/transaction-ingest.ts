import { eventColumns } from "@watchpost/events"
import type { ProjectEvent } from "@watchpost/events/interfaces"
import { PERFORMANCE_GROUPING_STRATEGY, detectPerformanceProblems } from "@watchpost/traces"
import type { TraceStore } from "@watchpost/traces/service"
import { Effect, Option } from "effect"
import { Digest } from "effect/crypto"

import {
  confirmLease,
  linkIssueRelease,
  textEncoder,
  type IngestDeps,
  type SaveOptions,
  type SaveResult,
} from "./ingest-context.ts"

export interface TransactionIngestDeps extends IngestDeps {
  readonly traces: TraceStore["Service"]
}

export const saveTransaction = Effect.fnUntraced(function* (
  deps: TransactionIngestDeps,
  event: ProjectEvent,
  options: SaveOptions,
) {
  const { event: data, project_id: projectId } = event
  const complete = confirmLease(options.complete)
  const problems = detectPerformanceProblems(data, event.raw)
  const [problemHashes, compressedRaw] = yield* Effect.all(
    [
      Effect.forEach(
        problems,
        (problem) =>
          deps.digest.digestHex(
            Digest.sha256,
            textEncoder.encode(`${problem.type}:${problem.fingerprint}`),
          ),
        { concurrency: 1 },
      ),
      deps.events.compressBody(event.raw),
    ],
    { concurrency: 2 },
  )
  const userKey = eventColumns(event.raw).user
  return yield* deps.database
    .transaction(
      Effect.gen(function* () {
        const result = yield* deps.traces.recordTransaction({
          projectId,
          event: data,
          raw: event.raw,
          receivedAt: options.receivedAt,
        })
        yield* deps.events.writeBody(event, options.receivedAt, compressedRaw)
        if (result.created) {
          const environment = Option.fromUndefinedOr(data.environment)
          const releaseVersion = Option.fromUndefinedOr(data.release)
          const release = yield* Option.match(releaseVersion, {
            onNone: () => Effect.succeedNone,
            onSome: (version) =>
              deps.releases.ensure({
                projectId,
                version,
                environment,
                timestamp: data.timestamp,
              }),
          })
          for (const [index, problem] of problems.entries()) {
            const hash = problemHashes[index]
            if (hash === undefined) continue
            const { issueId, isNew } = yield* deps.issues.record({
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
              environment,
              userKey,
            })
            yield* deps.issues.recordOccurrence({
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
              deps,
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
})
