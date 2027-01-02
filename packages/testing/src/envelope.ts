import { EventIdSchema, type EventId } from "@watchpost/events"
import { Option, Schema, Struct } from "effect"

const encoder = new TextEncoder()

const decodeEventId = (raw: string): EventId =>
  Option.getOrThrow(Schema.decodeOption(EventIdSchema)(raw))

export const makeEventId = (seed: number): EventId =>
  decodeEventId(seed.toString(16).padStart(32, "0"))

export type EnvelopeItem = {
  readonly header: Readonly<Record<string, unknown>>
  readonly payload: Readonly<Record<string, unknown>>
}

export const buildEnvelope = (
  header: Readonly<Record<string, unknown>>,
  items: readonly EnvelopeItem[],
): string =>
  [
    JSON.stringify(header),
    ...items.flatMap((item) => [JSON.stringify(item.header), JSON.stringify(item.payload)]),
    "",
  ].join("\n")

export const encodeEnvelopeBytes = (
  header: Readonly<Record<string, unknown>>,
  items: readonly {
    readonly header: Readonly<Record<string, unknown>>
    readonly payload: Uint8Array
  }[],
  options?: { readonly trailingNewline?: boolean; readonly autoLength?: boolean },
): Uint8Array<ArrayBuffer> => {
  const trailingNewline = options?.trailingNewline ?? true
  const autoLength = options?.autoLength ?? false
  const chunks: Uint8Array[] = [encoder.encode(`${JSON.stringify(header)}\n`)]
  for (const [index, item] of items.entries()) {
    const itemHeader = autoLength
      ? { ...item.header, length: item.payload.byteLength }
      : item.header
    chunks.push(encoder.encode(`${JSON.stringify(itemHeader)}\n`), item.payload)
    const isLast = index === items.length - 1
    if (!isLast || trailingNewline) chunks.push(encoder.encode("\n"))
  }
  const total = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0)
  const output = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    output.set(chunk, offset)
    offset += chunk.byteLength
  }
  return output
}

export const buildItemEnvelope = (
  eventId: string,
  itemType: "event" | "transaction",
  payload: Readonly<Record<string, unknown>>,
): string => buildEnvelope({ event_id: eventId }, [{ header: { type: itemType }, payload }])

export const buildEventEnvelope = (
  eventId: string,
  payload: Readonly<Record<string, unknown>>,
): string => buildItemEnvelope(eventId, "event", { event_id: eventId, ...payload })

export const buildTransactionEnvelope = (
  eventId: string,
  payload: Readonly<Record<string, unknown>>,
): string => buildItemEnvelope(eventId, "transaction", payload)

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
  ...Struct.pick(options, ["release"]),
  ...options.extra,
  exception: {
    values: [{ type: options.type, value: options.value, stacktrace: { frames: options.frames } }],
  },
})
