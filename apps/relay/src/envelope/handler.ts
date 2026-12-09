import { asProblems } from "@watchpost/contract"
import { IngestQueue } from "@watchpost/inbox"
import { ProjectStore } from "@watchpost/projects"
import { DateTime, Effect, Option } from "effect"
import type { HttpServerRequest } from "effect/http"
import type { EnvelopeParams } from "./api.ts"
import { readSentryAuth } from "./auth.ts"
import { readEnvelopeBody } from "./body.ts"
import { readEvent } from "./payload.ts"

export const handleEnvelope = Effect.fn("relay.handleEnvelope")(function* ({
  params,
  request,
}: {
  readonly params: EnvelopeParams
  readonly request: HttpServerRequest.HttpServerRequest
}) {
  const receivedAt = DateTime.toEpochMillis(yield* DateTime.now) / 1000
  const auth = yield* readSentryAuth(request)
  const projects = yield* ProjectStore
  const config = yield* projects.authorize(params.projectId, auth.sentry_key).pipe(asProblems)

  const envelope = yield* readEnvelopeBody(request)
  const event = yield* readEvent(envelope)
  const queue = yield* IngestQueue

  if (Option.isSome(event)) {
    yield* queue
      .insert({
        version: 1,
        event: { project_id: params.projectId, event: event.value.event, raw: event.value.raw },
        receivedAt,
        ...Option.match(config.projectRoot, {
          onNone: () => ({}),
          onSome: (projectRoot) => ({ projectRoot }),
        }),
        configRevision: config.revision,
      })
      .pipe(asProblems)
  }

  return {
    id: Option.match(event, { onNone: () => null, onSome: (value) => value.event.event_id }),
  }
})
