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

const decodeGroupingResult = Schema.decodeUnknownOption(GroupingResultSchema)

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

const makeDynamicText = (
  uuid: string,
  slug: string,
  quoted: string,
  hex: string,
  num: number,
  gap: string,
): string =>
  `Order ${uuid}${gap}failed calling https://api.example.com/${slug}?n=${num} at 0x${hex} with "${quoted}" code ${num}`

describe("getGrouping 冻结语料回归", () => {
  it("全部冻结语料产生与预期完全一致的归组成分树", () => {
    assert.isAbove(fixtureCases.length, 0)
    for (const fixture of fixtureCases) {
      const actual = getGrouping(fixture.input)
      assert.deepStrictEqual(actual, fixture.expected, `冻结语料归组漂移：${fixture.name}`)
    }
  })
})

describe("getGrouping 稳定性与区分度 PBT", () => {
  it.prop(
    "仅变化动态噪声（UUID、URL、引号串、十六进制、数字与空白）时，异常与消息归组完全一致",
    [
      Hex8Schema,
      Hex4Schema,
      Hex12Schema,
      Hex8Schema,
      Hex4Schema,
      Hex12Schema,
      UrlSlugSchema,
      UrlSlugSchema,
      QuotedPayloadSchema,
      QuotedPayloadSchema,
      PositiveIntSchema,
      PositiveIntSchema,
      SpacesSchema,
      SpacesSchema,
    ],
    ([a8, a4, a12, b8, b4, b12, slugA, slugB, qA, qB, numA, numB, gapA, gapB]) => {
      const uuidA = `${a8}-${a4}-4${a4.slice(1)}-a${a4.slice(1)}-${a12}`
      const uuidB = `${b8}-${b4}-4${b4.slice(1)}-b${b4.slice(1)}-${b12}`

      const textA = makeDynamicText(uuidA, slugA, qA, a8, numA, gapA)
      const textB = makeDynamicText(uuidB, slugB, qB, b8, numB, gapB)

      const excA: Event = {
        type: "error",
        event_id: EVENT_ID,
        timestamp: 1_700_000_000,
        exception: { values: [{ type: "HttpError", value: textA }] },
      }
      const excB: Event = {
        type: "error",
        event_id: EVENT_ID,
        timestamp: 1_700_000_001,
        exception: { values: [{ type: "HttpError", value: textB }] },
      }
      assert.deepStrictEqual(getGrouping(excA), getGrouping(excB))

      const msgA: Event = {
        type: "error",
        event_id: EVENT_ID,
        timestamp: 1_700_000_000,
        message: { formatted: textA },
      }
      const msgB: Event = {
        type: "error",
        event_id: EVENT_ID,
        timestamp: 1_700_000_001,
        message: { formatted: textB },
      }
      assert.deepStrictEqual(getGrouping(msgA), getGrouping(msgB))
    },
  )

  it.prop(
    "在末尾 3 个 in_app 帧之前追加任意历史帧与系统帧不改变归组，变更末尾帧路径或函数名必产生不同归组",
    [
      Schema.Array(
        Schema.Struct({
          filename: PathNameSchema,
          function: FuncNameSchema,
          in_app: Schema.Boolean,
        }),
      ).check(Schema.isMaxLength(6)),
      PathNameSchema,
      FuncNameSchema,
      PathNameSchema,
      FuncNameSchema,
    ],
    ([prefixFrames, tailFileA, tailFnA, tailFileB, tailFnB]) => {
      const tail: readonly Frame[] = [
        { filename: "src/mid1.ts", function: "mid1", in_app: true },
        { filename: "src/mid2.ts", function: "mid2", in_app: true },
        { filename: tailFileA, function: tailFnA, in_app: true },
      ]
      const systemNoise: readonly Frame[] = [
        { filename: "node_modules/lib/index.js", function: "wrap", in_app: false },
      ]

      const baseEvent: Event = {
        type: "error",
        event_id: EVENT_ID,
        timestamp: 1_700_000_000,
        exception: {
          values: [{ type: "TypeError", stacktrace: { frames: tail } }],
        },
      }
      const paddedEvent: Event = {
        type: "error",
        event_id: EVENT_ID,
        timestamp: 1_700_000_000,
        exception: {
          values: [
            {
              type: "TypeError",
              stacktrace: { frames: [...prefixFrames, ...tail, ...systemNoise] },
            },
          ],
        },
      }
      assert.deepStrictEqual(getGrouping(paddedEvent), getGrouping(baseEvent))

      if (tailFileA !== tailFileB || tailFnA !== tailFnB) {
        const differentEvent: Event = {
          type: "error",
          event_id: EVENT_ID,
          timestamp: 1_700_000_000,
          exception: {
            values: [
              {
                type: "TypeError",
                stacktrace: {
                  frames: [
                    { filename: "src/mid1.ts", function: "mid1", in_app: true },
                    { filename: "src/mid2.ts", function: "mid2", in_app: true },
                    { filename: tailFileB, function: tailFnB, in_app: true },
                  ],
                },
              },
            ],
          },
        }
        assert.notDeepEqual(getGrouping(differentEvent), getGrouping(baseEvent))
      }
    },
  )

  it.prop(
    "全系统帧回退末尾 3 帧、custom 指纹完全隔离正文、hybrid 长度与模板一致且输出恒满足 Schema",
    [
      Schema.Literals(EVENT_TYPE_VALUES),
      Schema.Array(
        Schema.Struct({
          abs_path: PathNameSchema,
          function: FuncNameSchema,
        }),
      ).check(Schema.isMinLength(1), Schema.isMaxLength(6)),
      Schema.Array(FingerprintLiteralSchema).check(Schema.isMinLength(1), Schema.isMaxLength(4)),
      Schema.String.check(Schema.isMaxLength(40)),
      Schema.String.check(Schema.isMaxLength(40)),
    ],
    ([type, systemFrames, customFingerprint, msgA, msgB]) => {
      const frames: readonly Frame[] = systemFrames.map((item) => ({ ...item, in_app: false }))
      const base: Event = {
        type,
        event_id: EVENT_ID,
        timestamp: 1_700_000_000,
        exception: { values: [{ type: "SystemError", stacktrace: { frames } }] },
      }
      const padded: Event = {
        ...base,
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
      }
      const baseGrouping = getGrouping(base)
      assert.isTrue(Option.isSome(decodeGroupingResult(baseGrouping)))
      assert.isAbove(baseGrouping.components.length, 0)
      assert.deepStrictEqual(baseGrouping, getGrouping(base))
      if (frames.length >= 3) {
        assert.deepStrictEqual(baseGrouping, getGrouping(padded))
      }

      const customA = getGrouping({
        type,
        event_id: EVENT_ID,
        timestamp: 1_700_000_000,
        message: { formatted: msgA },
        fingerprint: customFingerprint,
      })
      const customB = getGrouping({
        type,
        event_id: EVENT_ID,
        timestamp: 1_700_000_001,
        exception: { values: [{ type: "OtherError", value: msgB }] },
        fingerprint: customFingerprint,
      })
      assert.strictEqual(customA.source, "custom")
      assert.deepStrictEqual(customA, customB)

      const hybridTemplate = ["{{ default }}", ...customFingerprint]
      const hybrid = getGrouping({ ...base, fingerprint: hybridTemplate })
      assert.strictEqual(hybrid.source, "hybrid")
      assert.strictEqual(hybrid.components.length, hybridTemplate.length)
      assert.isTrue(Option.isSome(decodeGroupingResult(hybrid)))
    },
  )
})
