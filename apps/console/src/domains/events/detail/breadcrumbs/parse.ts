import type { StoredEvent } from "@watchpost/contract"
import { Option } from "effect"

import { asArray, asRecord, asText, type Raw } from "#/domains/events/detail/raw-fields.ts"

export type BreadcrumbView = {
  readonly id: string
  readonly type: string
  readonly category: Option.Option<string>
  readonly timestamp: Option.Option<number>
  readonly message: Option.Option<string>
  readonly level: Option.Option<string>
  readonly data: Option.Option<Readonly<Record<string, unknown>>>
  readonly virtual: boolean
}

const BREADCRUMB_TYPES = new Set([
  "default",
  "debug",
  "error",
  "navigation",
  "http",
  "info",
  "query",
  "ui",
  "user",
  "warning",
  "system",
  "session",
  "transaction",
  "device",
  "network",
  "connectivity",
])

const normalizeBreadcrumbType = (rawType: string, category: Option.Option<string>): string => {
  if (rawType === "exception") return "error"
  if (rawType !== "default") {
    return BREADCRUMB_TYPES.has(rawType) ? rawType : "default"
  }
  return Option.match(category, {
    onNone: () => "default",
    onSome: (value) => {
      const [head, tail] = value.split(".")
      if (head !== undefined && BREADCRUMB_TYPES.has(head)) return head
      if (head === "console" || head === "Logcat" || head === "Timber") return "debug"
      if (head === "session") return "navigation"
      if (
        head === "graphql" ||
        head === "mutation" ||
        head === "subscription" ||
        head === "data_loader"
      ) {
        return "query"
      }
      if (head === "sentry" && (tail === "transaction" || tail === "event")) {
        return "transaction"
      }
      return "default"
    },
  })
}

const breadcrumbData = (value: unknown): Option.Option<Readonly<Record<string, unknown>>> =>
  Option.map(asRecord(value), (record) => record)

const breadcrumbTimestamp = (value: unknown): Option.Option<number> =>
  typeof value === "number" && Number.isFinite(value) ? Option.some(value) : Option.none()

export function breadcrumbsFrom(raw: Raw): readonly BreadcrumbView[] {
  return asArray(raw.breadcrumbs).flatMap((item, index) => {
    const record = asRecord(item)
    if (Option.isNone(record)) return []
    const category = asText(record.value.category)
    const rawType = Option.getOrElse(asText(record.value.type), () => "default")
    const type = normalizeBreadcrumbType(rawType, category)
    return [
      {
        id: `${index}-${Option.getOrElse(category, () => "default")}`,
        type,
        category,
        timestamp: breadcrumbTimestamp(record.value.timestamp),
        message: asText(record.value.message),
        level: asText(record.value.level),
        data: breadcrumbData(record.value.data),
        virtual: false,
      },
    ]
  })
}

export function virtualBreadcrumbFrom(event: StoredEvent): Option.Option<BreadcrumbView> {
  const exception = event.event.exception?.values[0]
  if (exception !== undefined) {
    const data: Record<string, unknown> = {}
    if (exception.type !== undefined) data.type = exception.type
    if (exception.value !== undefined) data.value = exception.value
    return Option.some({
      id: "virtual",
      type: "error",
      category: Option.some("exception"),
      timestamp: Option.some(event.event.timestamp),
      message: Option.none(),
      level: Option.some("error"),
      data: Object.keys(data).length === 0 ? Option.none() : Option.some(data),
      virtual: true,
    })
  }
  const message = event.event.message?.formatted ?? event.event.message?.template
  if (message === undefined || message === "") return Option.none()
  return Option.some({
    id: "virtual",
    type: "info",
    category: Option.some("message"),
    timestamp: Option.some(event.event.timestamp),
    message: Option.some(message),
    level: Option.fromUndefinedOr(event.event.level),
    data: Option.none(),
    virtual: true,
  })
}
