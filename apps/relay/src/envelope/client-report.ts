import type { Envelope } from "@watchpost/envelope"
import type { DataCategory } from "@watchpost/inbox"
import type { OutcomeRecord } from "@watchpost/inbox/service"
import { Option, Schema } from "effect"

const CLIENT_REPORT_ITEM_TYPE = "client_report"

const reportSchema = Schema.Struct({
  discarded_events: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        reason: Schema.optionalKey(Schema.String),
        category: Schema.optionalKey(Schema.String),
        quantity: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThan(0))),
      }),
    ),
  ),
})

const decodeReport = Schema.decodeUnknownOption(Schema.fromJsonString(reportSchema))

const CATEGORIES: readonly DataCategory[] = ["error", "transaction", "attachment", "default"]

const asCategory = (value: string | undefined): DataCategory =>
  CATEGORIES.find((category) => category === value) ?? "error"

const toOutcomes = (payload: Uint8Array): readonly OutcomeRecord[] => {
  const report = decodeReport(Buffer.from(payload).toString("utf8"))
  if (Option.isNone(report)) return []
  return (report.value.discarded_events ?? []).map((discarded) => ({
    eventId: Option.none(),
    category: asCategory(discarded.category),
    outcome: "client_discard" as const,
    reason: Option.fromNullOr(discarded.reason ?? null),
    quantity: discarded.quantity ?? 1,
  }))
}

export const readClientReports = (envelope: Envelope): readonly OutcomeRecord[] =>
  envelope.items
    .filter((item) => item.header.type === CLIENT_REPORT_ITEM_TYPE)
    .flatMap((item) => toOutcomes(item.payload))
