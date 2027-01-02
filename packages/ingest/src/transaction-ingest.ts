import { eventColumns, type ProjectEvent } from "@watchpost/events"
import { PERFORMANCE_GROUPING_STRATEGY, detectPerformanceProblems } from "@watchpost/traces"
import type { TraceStore } from "@watchpost/traces/db"
import { Effect, Option } from "effect"
import { Digest } from "effect/crypto"

import {
  commitEvent,
  linkIssueRelease,
  textEncoder,
  type IngestDeps,
  type SaveOptions,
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
  return yield* commitEvent(
    deps,
    event,
    options,
    compressedRaw,
    Effect.gen(function* () {
      yield* deps.events.insertBody(event, options.receivedAt, compressedRaw)
      const traceId = yield* deps.traces.recordTransaction({
        projectId,
        event: data,
        raw: event.raw,
        receivedAt: options.receivedAt,
      })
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
        const { issueId, hashId, isNew } = yield* deps.issues.record({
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
          traceId,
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
          hashId,
          isNew,
          release,
          environment,
          data.timestamp,
        )
      }
      return { kind: "transaction", eventId: data.event_id } as const
    }),
  )
})
