import { Effect, Option } from "effect";
import type { HttpServerRequest } from "effect/http";
import { EventStream } from "@watchpost/eventstream";
import { readSentryAuth } from "./auth.ts";
import { readEnvelopeBody } from "./body.ts";
import { readEvent } from "./payload.ts";
import type { EnvelopeParams } from "./api.ts";

export const handleEnvelope = Effect.fn("relay.handleEnvelope")(function* ({
  params,
  request,
}: {
  readonly params: EnvelopeParams;
  readonly request: HttpServerRequest.HttpServerRequest;
}) {
  yield* readSentryAuth(request);

  const envelope = yield* readEnvelopeBody(request);
  const event = yield* readEvent(envelope);
  const stream = yield* EventStream;

  if (Option.isSome(event)) {
    yield* stream.insert({ project_id: params.projectId, event: event.value });
  }

  return { id: Option.match(event, { onNone: () => null, onSome: (value) => value.event_id }) };
});
