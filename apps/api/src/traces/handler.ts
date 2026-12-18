import { api } from "@watchpost/contract"
import { EventStore } from "@watchpost/eventstore/service"
import { NotFoundError } from "@watchpost/failure"
import { TraceStore } from "@watchpost/traces/service"
import { Effect, Option } from "effect"
import { HttpApiBuilder } from "effect/http-api"

import { requireProject } from "../auth/scopes.ts"

export const tracesHandlers = HttpApiBuilder.group(api, "traces", (handlers) =>
  Effect.gen(function* () {
    const traces = yield* TraceStore
    const events = yield* EventStore

    return handlers.handle(
      "getTrace",
      Effect.fn("traces.get")(function* ({ params }) {
        const projectId = yield* requireProject("event:read")
        yield* Effect.annotateCurrentSpan({ traceId: params.traceId })
        const spans = yield* traces.getTrace(projectId, params.traceId)
        const errors = yield* events.listByTrace(projectId, params.traceId)
        if (Option.isNone(spans) && errors.length === 0) {
          return yield* new NotFoundError({ detail: "Trace 不存在" })
        }
        return {
          trace_id: params.traceId,
          spans: Option.getOrElse(spans, () => []),
          errors,
        }
      }),
    )
  }),
)
