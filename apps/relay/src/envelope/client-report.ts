import type { Envelope } from "@watchpost/envelope"
import { DataCategorySchema } from "@watchpost/inbox"
import type { OutcomeRecord } from "@watchpost/inbox/service"
import { Option, Schema } from "effect"

const CLIENT_REPORT_ITEM_TYPE = "client_report"
const MAX_DISCARDED_EVENTS = 1000
const MAX_DISCARDED_QUANTITY = 1_000_000
const utf8 = new TextDecoder("utf-8")

const decodeReport = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Struct({
      discarded_events: Schema.optionalKey(
        Schema.Array(
          Schema.Struct({
            reason: Schema.optionalKey(Schema.String),
            category: Schema.optionalKey(Schema.String),
            quantity: Schema.optionalKey(
              Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: MAX_DISCARDED_QUANTITY })),
            ),
          }),
        ).check(Schema.isMaxLength(MAX_DISCARDED_EVENTS)),
      ),
    }),
  ),
)

const decodeCategory = Schema.decodeUnknownOption(DataCategorySchema)

export const readClientReports = (envelope: Envelope): readonly OutcomeRecord[] =>
  envelope.items
    .filter((item) => item.header.type === CLIENT_REPORT_ITEM_TYPE)
    .flatMap((item) =>
      Option.match(decodeReport(utf8.decode(item.payload)), {
        onNone: () => [],
        onSome: (report) =>
          (report.discarded_events ?? []).map((discarded) => ({
            eventId: Option.none(),
            category: Option.getOrElse(decodeCategory(discarded.category), () => "error" as const),
            outcome: "client_discard" as const,
            reason: Option.fromUndefinedOr(discarded.reason),
            quantity: discarded.quantity ?? 1,
          })),
      }),
    )
