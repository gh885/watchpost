import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { fileURLToPath } from "node:url"

import { assert, describe, it } from "@effect/vitest"
import {
  EVENT_TYPE_VALUES,
  EventIdSchema,
  EventSchema,
  type Event,
  type Frame,
} from "@watchpost/events/interfaces"
import { Option, Schema } from "effect"

import { getGrouping, GroupingResultSchema } from "../src/index.ts"

const FixtureCaseSchema = Schema.Struct({
  name: Schema.String,
  input: EventSchema,
  expected: GroupingResultSchema,
})

const FixtureCasesSchema = Schema.Array(FixtureCaseSchema)

const fixturesPath = resolve(
  fileURLToPath(new URL(".", import.meta.url)),
  "../../../tests/fixtures/grouping/cases.json",
)

const fixtureCases = Option.getOrThrow(
  Schema.decodeUnknownOption(FixtureCasesSchema)(JSON.parse(readFileSync(fixturesPath, "utf8"))),
)

const EVENT_ID = Option.getOrThrow(
  Schema.decodeOption(EventIdSchema)("22222222222222222222222222222222"),
)

const makeEvent = (overrides: Partial<Event>): Event => ({
  type: "error",
  event_id: EVENT_ID,
  timestamp: 1_700_000_000,
  ...overrides,
})

const withFrames = (frames: readonly Frame[]): Event =>
  makeEvent({ exception: { values: [{ type: "TypeError", stacktrace: { frames } }] } })

const Hex8Schema = Schema.String.check(Schema.isPattern(/^[0-9a-f]{8}$/u))
const Hex4Schema = Schema.String.check(Schema.isPattern(/^[0-9a-f]{4}$/u))
const Hex12Schema = Schema.String.check(Schema.isPattern(/^[0-9a-f]{12}$/u))
const UrlSlugSchema = Schema.String.check(Schema.isPattern(/^[a-z0-9-]{3,16}$/u))
const QuotedPayloadSchema = Schema.String.check(Schema.isPattern(/^[a-zA-Z0-9_-]{2,18}$/u))
const PositiveIntSchema = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 999_999 }))
const SpacesSchema = Schema.String.check(Schema.isPattern(/^[ \t\n]{1,4}$/u))
const PathNameSchema = Schema.Union([
  Schema.String.check(Schema.isPattern(/^src\/[a-z]{2,10}\.ts$/u)),
  Schema.String.check(Schema.isPattern(/^assets\/app\.[0-9a-f]{8}\.js$/u)),
  Schema.String.check(Schema.isPattern(/^C:\\app\\[a-z]{2,8}\.ts$/u)),
])
const FuncNameSchema = Schema.String.check(Schema.isPattern(/^[a-zA-Z][a-zA-Z0-9]{1,12}$/u))
const FingerprintLiteralSchema = Schema.String.check(Schema.isPattern(/^[a-z0-9_-]{1,16}$/u))

const NoiseSchema = Schema.Struct({
  h8: Hex8Schema,
  h4: Hex4Schema,
  h12: Hex12Schema,
  slug: UrlSlugSchema,
  quoted: QuotedPayloadSchema,
  num: PositiveIntSchema,
  gap: SpacesSchema,
})

const makeDynamicText = (noise: typeof NoiseSchema.Type): string => {
  const uuid = `${noise.h8}-${noise.h4}-4${noise.h4.slice(1)}-a${noise.h4.slice(1)}-${noise.h12}`
  return `Order ${uuid}${noise.gap}failed calling https://api.example.com/${noise.slug}?n=${noise.num} at 0x${noise.h8} with "${noise.quoted}" code ${noise.num}`
}

describe("getGrouping 归组规则", () => {
  it("消息中的 UUID、URL 与数字归一为占位符，空白折叠", () => {
    const result = getGrouping(
      makeEvent({
        message: {
          formatted:
            "Order 123e4567-e89b-12d3-a456-426614174000 failed at https://api.example.com/orders  500",
        },
      }),
    )

    assert.deepStrictEqual(result.components, [
      "error",
      "message",
      "Order <uuid> failed at <url> <num>",
    ])
  })

  it("仅数字不同的两条消息归组一致", () => {
    const first = getGrouping(makeEvent({ message: { formatted: "timeout after 100 ms" } }))
    const second = getGrouping(makeEvent({ message: { formatted: "timeout after 250 ms" } }))

    assert.deepStrictEqual(first, second)
  })
})

describe("getGrouping 冻结语料回归", () => {
  it.each(fixtureCases)("冻结语料：$name", (fixture) => {
    assert.deepStrictEqual(getGrouping(fixture.input), fixture.expected)
  })
})

describe("getGrouping 稳定性与区分度 PBT", () => {
  it.prop("仅动态噪声变化时异常与消息归组一致", { a: NoiseSchema, b: NoiseSchema }, ({ a, b }) => {
    const textA = makeDynamicText(a)
    const textB = makeDynamicText(b)

    assert.deepStrictEqual(
      getGrouping(makeEvent({ exception: { values: [{ type: "HttpError", value: textA }] } })),
      getGrouping(
        makeEvent({
          timestamp: 1_700_000_001,
          exception: { values: [{ type: "HttpError", value: textB }] },
        }),
      ),
    )

    assert.deepStrictEqual(
      getGrouping(makeEvent({ message: { formatted: textA } })),
      getGrouping(makeEvent({ timestamp: 1_700_000_001, message: { formatted: textB } })),
    )
  })

  it.prop(
    "追加历史帧不改变归组，变更末尾帧必改变归组",
    {
      prefixFrames: Schema.Array(
        Schema.Struct({
          filename: PathNameSchema,
          function: FuncNameSchema,
          in_app: Schema.Boolean,
        }),
      ).check(Schema.isMaxLength(6)),
      tailFileA: PathNameSchema,
      tailFnA: FuncNameSchema,
      tailFileB: PathNameSchema,
      tailFnB: FuncNameSchema,
    },
    ({ prefixFrames, tailFileA, tailFnA, tailFileB, tailFnB }) => {
      const tail: readonly Frame[] = [
        { filename: "src/mid1.ts", function: "mid1", in_app: true },
        { filename: "src/mid2.ts", function: "mid2", in_app: true },
        { filename: tailFileA, function: tailFnA, in_app: true },
      ]
      const systemNoise: readonly Frame[] = [
        { filename: "node_modules/lib/index.js", function: "wrap", in_app: false },
      ]

      const baseEvent = withFrames(tail)
      const paddedEvent = withFrames([...prefixFrames, ...tail, ...systemNoise])
      assert.deepStrictEqual(getGrouping(paddedEvent), getGrouping(baseEvent))

      if (tailFileA !== tailFileB || tailFnA !== tailFnB) {
        const differentEvent = withFrames([
          { filename: "src/mid1.ts", function: "mid1", in_app: true },
          { filename: "src/mid2.ts", function: "mid2", in_app: true },
          { filename: tailFileB, function: tailFnB, in_app: true },
        ])
        assert.notDeepEqual(getGrouping(differentEvent), getGrouping(baseEvent))
      }
    },
  )

  it.prop(
    "全系统帧回退末尾 3 帧",
    {
      type: Schema.Literals(EVENT_TYPE_VALUES),
      systemFrames: Schema.Array(
        Schema.Struct({ abs_path: PathNameSchema, function: FuncNameSchema }),
      ).check(Schema.isMinLength(1), Schema.isMaxLength(6)),
    },
    ({ type, systemFrames }) => {
      const frames: readonly Frame[] = systemFrames.map((item) => ({ ...item, in_app: false }))
      const base = makeEvent({
        type,
        exception: { values: [{ type: "SystemError", stacktrace: { frames } }] },
      })
      const padded = makeEvent({
        type,
        exception: {
          values: [
            {
              type: "SystemError",
              stacktrace: {
                frames: [
                  { abs_path: "src/early.ts", function: "early", in_app: false },
                  ...frames.slice(-3),
                ],
              },
            },
          ],
        },
      })
      const baseGrouping = getGrouping(base)
      assert.isAbove(baseGrouping.components.length, 0)
      if (frames.length >= 3) {
        assert.deepStrictEqual(baseGrouping, getGrouping(padded))
      }
    },
  )

  it.prop(
    "custom 指纹隔离正文，hybrid 保留模板长度",
    {
      type: Schema.Literals(EVENT_TYPE_VALUES),
      customFingerprint: Schema.Array(FingerprintLiteralSchema).check(
        Schema.isMinLength(1),
        Schema.isMaxLength(4),
      ),
      msgA: Schema.String.check(Schema.isMaxLength(40)),
      msgB: Schema.String.check(Schema.isMaxLength(40)),
    },
    ({ type, customFingerprint, msgA, msgB }) => {
      const customA = getGrouping(
        makeEvent({ type, message: { formatted: msgA }, fingerprint: customFingerprint }),
      )
      const customB = getGrouping(
        makeEvent({
          type,
          timestamp: 1_700_000_001,
          exception: { values: [{ type: "OtherError", value: msgB }] },
          fingerprint: customFingerprint,
        }),
      )
      assert.strictEqual(customA.source, "custom")
      assert.deepStrictEqual(customA, customB)

      const hybridTemplate = ["{{ default }}", ...customFingerprint]
      const hybrid = getGrouping(
        makeEvent({ type, message: { formatted: msgA }, fingerprint: hybridTemplate }),
      )
      assert.strictEqual(hybrid.source, "hybrid")
      assert.strictEqual(hybrid.components.length, hybridTemplate.length)
    },
  )
})
