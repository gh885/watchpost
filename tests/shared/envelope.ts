import { EventIdSchema, type EventId } from "@watchpost/events/interfaces"
import { makeDecoder } from "@watchpost/testing/effect"
import { fetchHttp, type HttpResult } from "@watchpost/testing/http"
import { Schema } from "effect"

export const RelayAckSchema = Schema.Struct({ id: Schema.NullOr(Schema.String) })

const decodeEventId = makeDecoder(EventIdSchema)

export const makeEventId = (seed: number): EventId =>
  decodeEventId(seed.toString(16).padStart(32, "0"))

export const buildEnvelope = (
  header: Readonly<Record<string, unknown>>,
  items: readonly {
    readonly header: Readonly<Record<string, unknown>>
    readonly payload: Readonly<Record<string, unknown>>
  }[],
): string =>
  [
    JSON.stringify(header),
    ...items.flatMap((item) => [JSON.stringify(item.header), JSON.stringify(item.payload)]),
    "",
  ].join("\n")

export const buildEventEnvelope = (
  eventId: string,
  payload: Readonly<Record<string, unknown>>,
): string =>
  buildEnvelope({ event_id: eventId }, [
    { header: { type: "event" }, payload: { event_id: eventId, ...payload } },
  ])

export const buildClientReportEnvelope = (
  discarded: readonly {
    readonly reason: string
    readonly category: string
    readonly quantity: number
  }[],
): string =>
  buildEnvelope({}, [
    { header: { type: "client_report" }, payload: { discarded_events: discarded } },
  ])

export const messagePayload = (options: {
  readonly timestamp: number
  readonly formatted: string
  readonly environment?: string
  readonly level?: string
}): Record<string, unknown> => ({
  timestamp: options.timestamp,
  level: options.level ?? "error",
  environment: options.environment ?? "prod",
  message: { formatted: options.formatted },
})

export const errorPayload = (options: {
  readonly timestamp: number
  readonly type: string
  readonly value: string
  readonly frames: readonly Readonly<Record<string, unknown>>[]
  readonly environment?: string
  readonly release?: string
  readonly extra?: Readonly<Record<string, unknown>>
}): Record<string, unknown> => ({
  timestamp: options.timestamp,
  level: "error",
  environment: options.environment ?? "prod",
  ...(options.release !== undefined ? { release: options.release } : {}),
  ...options.extra,
  exception: {
    values: [{ type: options.type, value: options.value, stacktrace: { frames: options.frames } }],
  },
})

export const sendEnvelope = (
  relayUrl: string,
  projectId: string,
  publicKey: string,
  body: BodyInit,
  extraHeaders?: Readonly<Record<string, string>>,
): Promise<HttpResult> =>
  fetchHttp(`${relayUrl}/api/${projectId}/envelope/`, {
    method: "POST",
    headers: {
      "content-type": "application/x-sentry-envelope",
      "x-sentry-auth": `Sentry sentry_version=7, sentry_key=${publicKey}`,
      ...extraHeaders,
    },
    body,
  })
