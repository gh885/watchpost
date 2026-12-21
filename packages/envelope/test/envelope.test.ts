import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { fileURLToPath } from "node:url"

import { assert, describe, it } from "@effect/vitest"
import { Effect, Option, Result, Schema } from "effect"
import { SecureRandom } from "effect/crypto"
import { TestClock } from "effect/testing"

import { decodeEvent, parseEnvelope, type ParseErrorCode } from "../src/index.ts"

const encoder = new TextEncoder()
const decoder = new TextDecoder("utf-8")

const fixturesDir = resolve(
  fileURLToPath(new URL(".", import.meta.url)),
  "../../../tests/fixtures/envelope",
)

const readFixture = (name: string): Uint8Array =>
  new Uint8Array(readFileSync(resolve(fixturesDir, name)))

const expectSuccess = <A, E>(result: Result.Result<A, E>, message?: string): A => {
  if (Result.isFailure(result))
    assert.fail(message ?? `预期成功，实际失败：${String(result.failure)}`)
  return result.success
}

const expectSome = <A>(option: Option.Option<A>, message?: string): A => {
  if (Option.isNone(option)) assert.fail(message ?? "预期 Option.Some")
  return option.value
}

const ItemTypeSchema = Schema.String.check(Schema.isPattern(/^[a-z][a-z0-9_]{0,15}$/u))

const SizedPayloadSchema = Schema.String.check(Schema.isMaxLength(80))

const LinePayloadSchema = Schema.String.check(Schema.isPattern(/^[^\n]{0,60}$/u))

const GeneratedItemSchema = Schema.Union([
  Schema.Struct({
    sized: Schema.Literal(true),
    type: ItemTypeSchema,
    payload: SizedPayloadSchema,
  }),
  Schema.Struct({
    sized: Schema.Literal(false),
    type: ItemTypeSchema,
    payload: LinePayloadSchema,
  }),
])

const RandomBytesSchema = Schema.Array(
  Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 255 })),
).check(Schema.isMaxLength(160))

const MutationOpSchema = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("truncate"),
    ratio: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 100 })),
  }),
  Schema.Struct({
    kind: Schema.Literal("flip"),
    position: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 1000 })),
    byte: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 255 })),
  }),
  Schema.Struct({
    kind: Schema.Literal("insert_newline"),
    position: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 1000 })),
  }),
  Schema.Struct({
    kind: Schema.Literal("corrupt_length"),
    delta: Schema.Literals([-5, 1, 50]),
  }),
])

const Hex32Schema = Schema.String.check(Schema.isPattern(/^[0-9a-f]{32}$/u))
const UnknownExtraValueSchema = Schema.Union([
  Schema.String.check(Schema.isMaxLength(30)),
  Schema.Int.check(Schema.isBetween({ minimum: -100, maximum: 100 })),
  Schema.Boolean,
])

const encodeEnvelope = (
  header: Record<string, unknown>,
  items: readonly {
    readonly header: Record<string, unknown>
    readonly payload: Uint8Array
  }[],
  trailingNewline: boolean,
): Uint8Array => {
  const parts: Uint8Array[] = [encoder.encode(`${JSON.stringify(header)}\n`)]
  for (const [index, item] of items.entries()) {
    parts.push(encoder.encode(`${JSON.stringify(item.header)}\n`))
    parts.push(item.payload)
    const isLast = index === items.length - 1
    if (!isLast || trailingNewline) parts.push(encoder.encode("\n"))
  }
  const total = parts.reduce((sum, chunk) => sum + chunk.byteLength, 0)
  const output = new Uint8Array(total)
  let offset = 0
  for (const chunk of parts) {
    output.set(chunk, offset)
    offset += chunk.byteLength
  }
  return output
}

const mutateEnvelope = (raw: Uint8Array, mutation: typeof MutationOpSchema.Type): Uint8Array => {
  if (mutation.kind === "truncate") {
    const length = Math.floor((raw.byteLength * mutation.ratio) / 100)
    return raw.slice(0, length)
  }
  if (mutation.kind === "flip") {
    if (raw.byteLength === 0) return raw
    const copy = raw.slice()
    copy[mutation.position % copy.byteLength] = mutation.byte
    return copy
  }
  if (mutation.kind === "insert_newline") {
    const pos = raw.byteLength === 0 ? 0 : mutation.position % (raw.byteLength + 1)
    const out = new Uint8Array(raw.byteLength + 1)
    out.set(raw.slice(0, pos), 0)
    out[pos] = 0x0a
    out.set(raw.slice(pos), pos + 1)
    return out
  }
  const text = decoder.decode(raw)
  const replaced = text.replace(/"length":(\d+)/u, (_m, n: string) => {
    const next = Number(n) + mutation.delta
    return `"length":${next}`
  })
  return encoder.encode(replaced)
}

const encodeGeneratedItems = (items: readonly (typeof GeneratedItemSchema.Type)[]) =>
  items.map((item) => {
    const bytes = encoder.encode(item.payload)
    return {
      header: item.sized ? { type: item.type, length: bytes.byteLength } : { type: item.type },
      payload: bytes,
    }
  })

describe("parseEnvelope 字节流解帧不变量", () => {
  it.prop(
    "混合显式字节长度与单行隐式载荷的多 item envelope 解帧往返一致",
    {
      items: Schema.Array(GeneratedItemSchema).check(Schema.isMaxLength(8)),
      trailingNewline: Schema.Boolean,
    },
    ({ items, trailingNewline }) => {
      const encodedItems = encodeGeneratedItems(items)
      const raw = encodeEnvelope(
        { event_id: "9ec79c33ec9942ab8353589fcb2e04dc" },
        encodedItems,
        trailingNewline,
      )

      const { header, items: parsedItems } = expectSuccess(
        parseEnvelope(raw),
        "合法 envelope 不应解析失败",
      )
      assert.strictEqual(header.event_id, "9ec79c33ec9942ab8353589fcb2e04dc")
      assert.strictEqual(parsedItems.length, items.length)
      for (const [index, item] of items.entries()) {
        const parsedItem = parsedItems[index]
        const expectedBytes = encodedItems[index]?.payload
        assert.isDefined(parsedItem)
        assert.isDefined(expectedBytes)
        assert.strictEqual(parsedItem.header.type, item.type)
        assert.deepStrictEqual(parsedItem.payload, expectedBytes)
      }
    },
  )

  it.prop(
    "合法多 item envelope 经局部截断/字节翻转/换行插入/长度篡改后永不抛异常且偏移合法",
    {
      items: Schema.Array(GeneratedItemSchema).check(Schema.isMinLength(1), Schema.isMaxLength(5)),
      trailingNewline: Schema.Boolean,
      mutation: MutationOpSchema,
    },
    ({ items, trailingNewline, mutation }) => {
      const raw = encodeEnvelope({}, encodeGeneratedItems(items), trailingNewline)
      const mutated = mutateEnvelope(raw, mutation)
      const parsed = parseEnvelope(mutated)
      if (Result.isFailure(parsed)) {
        assert.isAtLeast(parsed.failure.offset, 0)
        assert.isAtMost(parsed.failure.offset, mutated.byteLength)
      }
    },
  )

  it.prop(
    "任意随机字节流永不抛异常且失败时偏移不越界",
    { bytes: RandomBytesSchema },
    ({ bytes }) => {
      const body = Uint8Array.from(bytes)
      const parsed = parseEnvelope(body)
      if (Result.isFailure(parsed)) {
        assert.isAtLeast(parsed.failure.offset, 0)
        assert.isAtMost(parsed.failure.offset, body.byteLength)
      }
    },
  )

  it.each<{
    readonly name: string
    readonly body: Uint8Array
    readonly code: ParseErrorCode
    readonly offset: number
  }>([
    {
      name: "头缺换行",
      body: encoder.encode("{}"),
      code: "EnvelopeHeaderMissingNewline",
      offset: 0,
    },
    {
      name: "头非 UTF-8",
      body: Uint8Array.from([0xff, 0xfe, 0x0a]),
      code: "EnvelopeHeaderNotUtf8",
      offset: 0,
    },
    {
      name: "头非 JSON 对象",
      body: encoder.encode("[1,2]\n"),
      code: "EnvelopeHeaderNotJsonObject",
      offset: 0,
    },
    {
      name: "item 头缺换行",
      body: encoder.encode('{}\n{"type":"event"}'),
      code: "ItemHeaderMissingNewline",
      offset: 3,
    },
    {
      name: "item 头非 UTF-8",
      body: Uint8Array.from([0x7b, 0x7d, 0x0a, 0xc3, 0x28, 0x0a]),
      code: "ItemHeaderNotUtf8",
      offset: 3,
    },
    {
      name: "item 头非 JSON 对象",
      body: encoder.encode('{}\n"hello"\n'),
      code: "ItemHeaderNotJsonObject",
      offset: 3,
    },
    {
      name: "item 头缺 type",
      body: encoder.encode("{}\n{}\n{}"),
      code: "ItemHeaderInvalid",
      offset: 3,
    },
    {
      name: "item 头 length 为负数",
      body: encoder.encode('{}\n{"type":"event","length":-1}\n{}'),
      code: "ItemHeaderInvalid",
      offset: 3,
    },
    {
      name: "item 长度溢出",
      body: encoder.encode('{}\n{"type":"event","length":10}\nabc'),
      code: "ItemLengthOverflow",
      offset: 32,
    },
    {
      name: "定长载荷后紧跟非换行字符",
      body: encoder.encode('{}\n{"type":"event","length":2}\n{}x'),
      code: "ItemPayloadMissingNewline",
      offset: 33,
    },
  ])("协议失败码与字节偏移：%s", ({ body, code, offset }) => {
    const result = parseEnvelope(body)
    assert.isTrue(Result.isFailure(result))
    if (Result.isFailure(result)) {
      assert.strictEqual(result.failure.code, code)
      assert.strictEqual(result.failure.offset, offset)
    }
  })

  it("容忍头行尾 CR 并忽略非法可选头字段", () => {
    const emptyWithCr = expectSuccess(parseEnvelope(encoder.encode("{}\r\n")))
    assert.strictEqual(emptyWithCr.items.length, 0)

    const partial = expectSuccess(
      parseEnvelope(
        encoder.encode('{"event_id":123,"dsn":true,"sent_at":"2026-12-01T00:00:00Z"}\n'),
      ),
    )
    assert.isUndefined(partial.header.event_id)
    assert.isUndefined(partial.header.dsn)
    assert.strictEqual(partial.header.sent_at, "2026-12-01T00:00:00Z")
  })
})

const encodeEventEnvelope = (
  header: Record<string, unknown>,
  payload: Record<string, unknown>,
  itemType: "event" | "transaction" = "event",
): Uint8Array =>
  encoder.encode(
    `${JSON.stringify(header)}\n${JSON.stringify({ type: itemType })}\n${JSON.stringify(payload)}\n`,
  )

const runDecode = (raw: Uint8Array) =>
  decodeEvent(expectSuccess(parseEnvelope(raw), "测试构造的 envelope 应解帧成功"))

it.layer(SecureRandom.layerWebCrypto)("decodeEvent 协议容错与冻结语料回归", (test) => {
  test.effect.prop(
    "随机载荷下的 event/transaction 映射满足 id 优先级、未知字段保真与非法数组项剔除不变量",
    {
      itemType: Schema.Literals(["event", "transaction"]),
      headerId: Schema.UndefinedOr(Hex32Schema),
      payloadId: Schema.UndefinedOr(Hex32Schema),
      badLevel: Schema.Boolean,
      extraFlag: UnknownExtraValueSchema,
      validFrames: Schema.Array(
        Schema.Struct({
          filename: Schema.String.check(Schema.isPattern(/^src\/[a-z]{1,8}\.ts$/u)),
        }),
      ).check(Schema.isMaxLength(4)),
      invalidFrameCount: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 3 })),
    },
    ({ itemType, headerId, payloadId, badLevel, extraFlag, validFrames, invalidFrameCount }) =>
      Effect.gen(function* () {
        yield* TestClock.setTime(1_700_000_000_000)
        const brokenFrames = Array.from({ length: invalidFrameCount }, () => ({
          lineno: 10,
          function: "noPath",
        }))
        const payload: Record<string, unknown> = {
          ...(payloadId === undefined ? {} : { event_id: payloadId }),
          level: badLevel ? "not-a-valid-level" : "error",
          custom_extra: extraFlag,
          exception: {
            values: [
              { mechanism: { type: "generic" } },
              {
                type: "RangeError",
                value: "out of range",
                stacktrace: { frames: [...validFrames, ...brokenFrames] },
              },
            ],
          },
        }
        const header: Record<string, unknown> = headerId === undefined ? {} : { event_id: headerId }

        const { event, raw } = expectSome(
          yield* runDecode(encodeEventEnvelope(header, payload, itemType)),
        )
        assert.match(event.event_id, /^[0-9a-f]{32}$/u)
        if (payloadId !== undefined) assert.strictEqual(event.event_id, payloadId)
        else if (headerId !== undefined) assert.strictEqual(event.event_id, headerId)
        assert.strictEqual(event.type, itemType === "transaction" ? "transaction" : "error")
        assert.strictEqual(event.level, badLevel ? undefined : "error")
        assert.strictEqual(raw.custom_extra, extraFlag)

        const values = event.exception?.values ?? []
        assert.strictEqual(values.length, 1, "缺 type 与 value 的异常项必被剔除")
        const frames = values[0]?.stacktrace?.frames ?? []
        assert.strictEqual(frames.length, validFrames.length, "缺路径帧必被剔除")
        for (const frame of frames) {
          assert.isTrue(frame.filename !== undefined || frame.abs_path !== undefined)
        }
      }),
  )

  test.effect("缺省 timestamp 取时钟且 default 类型映射为 error，非法 event_id 必拒绝", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(1_700_000_000_500)

      const { event } = expectSome(
        yield* runDecode(
          encodeEventEnvelope(
            {},
            { event_id: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", type: "default" },
          ),
        ),
      )
      assert.strictEqual(event.type, "error")
      assert.strictEqual(event.timestamp, 1_700_000_000.5)

      const badPayloadId = yield* Effect.flip(
        runDecode(encoder.encode('{}\n{"type":"event"}\n{"event_id":"NOT-HEX"}\n')),
      )
      assert.strictEqual(badPayloadId.reason, "InvalidEventId")

      const badHeaderId = yield* Effect.flip(
        runDecode(
          encoder.encode('{"event_id":"UPPERCASE00000000000000000000000"}\n{"type":"event"}\n{}\n'),
        ),
      )
      assert.strictEqual(badHeaderId.reason, "InvalidEventId")
    }),
  )

  test.effect(
    "无 event item 返回 None，多 event item 只映射第一个，非法载荷与不支持类型返回结构化错误",
    () =>
      Effect.gen(function* () {
        const noEvent = yield* runDecode(encoder.encode('{}\n{"type":"session"}\n{"sid":"1"}\n'))
        assert.isTrue(Option.isNone(noEvent))

        const { event } = expectSome(
          yield* runDecode(
            encoder.encode(
              '{}\n{"type":"event"}\n{"event_id":"11111111111111111111111111111111","message":"first"}\n' +
                '{"type":"event"}\n{"event_id":"22222222222222222222222222222222","message":"second"}\n',
            ),
          ),
        )
        assert.strictEqual(event.event_id, "11111111111111111111111111111111")
        assert.strictEqual(event.message?.formatted, "first")

        const badJson = yield* Effect.flip(
          runDecode(encoder.encode('{}\n{"type":"event"}\nnot-json\n')),
        )
        assert.strictEqual(badJson.reason, "MalformedPayload")

        const unsupported = yield* Effect.flip(
          runDecode(encoder.encode('{}\n{"type":"event"}\n{"type":"replay"}\n')),
        )
        assert.strictEqual(unsupported.reason, "UnsupportedType")
      }),
  )

  test.effect(
    "合并 logentry 与 message、仅保留 contexts.trace 合法子键并剔除非对象帧与非法行号",
    () =>
      Effect.gen(function* () {
        const { event } = expectSome(
          yield* runDecode(
            encodeEventEnvelope(
              {},
              {
                event_id: "cccccccccccccccccccccccccccccccc",
                timestamp: 1_700_000_000,
                platform: 999,
                message: "msg-formatted",
                logentry: { message: "tpl %s", params: ["a"] },
                contexts: {
                  trace: { trace_id: "1391e2e599eb4dc79d7a13112db3be2a", span_id: 123 },
                  browser: { name: "Chrome" },
                },
                exception: {
                  values: [
                    {
                      type: "TypeError",
                      value: "boom",
                      stacktrace: {
                        frames: [
                          { filename: "src/app.ts", lineno: "bad", colno: 4, in_app: true },
                          "garbage-frame",
                        ],
                      },
                    },
                  ],
                },
              },
            ),
          ),
        )

        assert.isUndefined(event.platform)
        assert.deepStrictEqual(event.message, {
          template: "tpl %s",
          formatted: "msg-formatted",
          params: ["a"],
        })
        assert.deepStrictEqual(event.contexts, {
          trace: { trace_id: "1391e2e599eb4dc79d7a13112db3be2a" },
        })
        assert.deepStrictEqual(event.exception?.values[0]?.stacktrace?.frames, [
          { filename: "src/app.ts", colno: 4, in_app: true },
        ])
      }),
  )

  test.effect("真实 Node SDK 链式异常 envelope 解帧并映射完整", () =>
    Effect.gen(function* () {
      const parsed = expectSuccess(parseEnvelope(readFixture("node-sdk-chained-error.envelope")))
      assert.strictEqual(parsed.items.length, 1)

      const { event, raw } = expectSome(yield* decodeEvent(parsed))
      assert.strictEqual(event.event_id, "47b554925ed34f73ba4a8265217cdde1")
      assert.strictEqual(event.platform, "node")
      assert.strictEqual(event.environment, "capture")
      assert.strictEqual(event.exception?.values.length, 2)
      assert.strictEqual(event.exception?.values[0]?.value, "底层原因：连接数据库失败")
      assert.strictEqual(event.exception?.values[1]?.value, "Watchpost 协议采集样本")
      assert.strictEqual(event.contexts?.trace?.trace_id, "1391e2e599eb4dc79d7a13112db3be2a")
      assert.isDefined(raw.breadcrumbs)
      assert.isDefined(raw.tags)
    }),
  )

  test.effect(
    "多 item 浏览器 SDK envelope（含多字节 UTF-8 与内部换行定长附件）解帧并提取首个 event",
    () =>
      Effect.gen(function* () {
        const parsed = expectSuccess(parseEnvelope(readFixture("browser-sdk-multi-item.envelope")))
        assert.strictEqual(parsed.items.length, 3)
        assert.strictEqual(parsed.items[0]?.header.type, "attachment")
        assert.strictEqual(decoder.decode(parsed.items[0]?.payload), "第一行\n第二行\nend")
        assert.strictEqual(parsed.items[1]?.header.type, "session")
        assert.strictEqual(parsed.items[2]?.header.type, "event")

        const { event, raw } = expectSome(yield* decodeEvent(parsed))
        assert.strictEqual(event.event_id, "9ec79c33ec9942ab8353589fcb2e04dc")
        assert.strictEqual(event.type, "error")
        assert.strictEqual(event.release, "web@1.4.0")
        assert.strictEqual(event.exception?.values[0]?.value, "无法读取空对象的属性")
        assert.isDefined(raw.debug_meta)
      }),
  )
})
