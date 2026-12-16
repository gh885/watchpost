import { fetchHttp, stringifyJson, type HttpResult } from "./http.ts"

export const buildEventEnvelope = (
  eventId: string,
  payload: Readonly<Record<string, unknown>>,
): string =>
  `${stringifyJson({ event_id: eventId })}\n${stringifyJson({ type: "event" })}\n${stringifyJson({ event_id: eventId, ...payload })}\n`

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
