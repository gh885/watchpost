import { assert, describe, it } from "@effect/vitest"
import {
  EVENT_TYPE_VALUES,
  EventIdSchema,
  RAW_EVENT_VERSION,
  type Event,
  type Frame,
  type ProjectEvent,
  type RawEvent,
} from "@watchpost/events/interfaces"
import { ProjectIdSchema } from "@watchpost/projects"
import { Option, Schema } from "effect"

import { VENDOR_MARKERS, describe as describeEvent, eventColumns, normalize } from "../src/index.ts"
import { REDACTED_TEXT } from "../src/ingest/scrub/regexes.ts"

const PROJECT_ID = Option.getOrThrow(
  Schema.decodeOption(ProjectIdSchema)("00000000-0000-4000-8000-000000000001"),
)

const EVENT_ID = Option.getOrThrow(
  Schema.decodeOption(EventIdSchema)("11111111111111111111111111111111"),
)

const makeProjectEvent = (
  overrides: Partial<Event> = {},
  rawExtras: Record<string, unknown> = {},
): ProjectEvent => {
  const event: Event = {
    type: "error",
    event_id: EVENT_ID,
    timestamp: 1_700_000_000,
    ...overrides,
  }
  return {
    project_id: PROJECT_ID,
    event,
    raw: { ...event, ...rawExtras },
  }
}

const BaseNowSchema = Schema.Int.check(
  Schema.isBetween({ minimum: 1_600_000_000, maximum: 1_900_000_000 }),
)

const TimestampDeltaSchema = Schema.Union([
  Schema.Literals([-1, 0, 59, 60, 61]),
  Schema.Int.check(Schema.isBetween({ minimum: -86_400, maximum: 86_400 })),
])

const RawFramePathSchema = Schema.Union([
  Schema.Literals([
    "",
    "src/app.ts",
    "file://C:\\repo\\app\\src\\checkout.ts",
    "/srv/app/node_modules/pkg/index.js",
    "node:internal/process",
    "webpack/bootstrap/runtime.js",
    "<anonymous>",
  ]),
  Schema.String.check(Schema.isMaxLength(40)),
])

const RawFrameInputSchema = Schema.Struct({
  filename: Schema.optionalKey(RawFramePathSchema),
  abs_path: Schema.optionalKey(RawFramePathSchema),
  function: Schema.optionalKey(
    Schema.Union([
      Schema.Literals(["", "?", "   ", "submit"]),
      Schema.String.check(Schema.isMaxLength(20)),
    ]),
  ),
  lineno: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: -5, maximum: 500 }))),
  colno: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: -5, maximum: 500 }))),
  in_app: Schema.optionalKey(Schema.Boolean),
  context_line: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(320))),
  pre_context: Schema.optionalKey(
    Schema.Array(Schema.String.check(Schema.isMaxLength(300))).check(Schema.isMaxLength(8)),
  ),
  post_context: Schema.optionalKey(
    Schema.Array(Schema.String.check(Schema.isMaxLength(300))).check(Schema.isMaxLength(8)),
  ),
})

const ProjectRootOptionSchema = Schema.Literals(["", "/srv/app", "C:\\repo\\app\\"])

const TagValueInputSchema = Schema.Union([
  Schema.String.check(Schema.isMaxLength(260)),
  Schema.Int.check(Schema.isBetween({ minimum: -100, maximum: 100 })),
  Schema.Boolean,
  Schema.Null,
])

describe("normalize 归一化与 raw 合并/脱敏不变量", () => {
  it.prop(
    "超过 now + 60 秒的未来时间戳一律夹至 now，60 秒内与历史时间保持原值，且事务结束不早于开始",
    [BaseNowSchema, TimestampDeltaSchema, TimestampDeltaSchema],
    ([now, startDelta, endDelta]) => {
      const timestamp = now + endDelta
      const errorResult = normalize(makeProjectEvent({ timestamp }), {
        now,
        projectRoot: Option.none(),
      })
      const expectedEnd = endDelta > 60 ? now : timestamp
      assert.strictEqual(errorResult.event.timestamp, expectedEnd)
      assert.strictEqual(errorResult.raw.timestamp, expectedEnd)

      const startTimestamp = now + startDelta
      const txResult = normalize(
        makeProjectEvent({
          type: "transaction",
          start_timestamp: startTimestamp,
          timestamp,
        }),
        { now, projectRoot: Option.none() },
      )
      const expectedStart = startDelta > 60 ? now : startTimestamp
      assert.strictEqual(txResult.event.start_timestamp, expectedStart)
      assert.strictEqual(txResult.event.timestamp, Math.max(expectedStart, expectedEnd))
      assert.isAtLeast(txResult.event.timestamp, txResult.event.start_timestamp ?? 0)
      assert.isAtMost(txResult.event.timestamp, now + 60)
      assert.isAtMost(txResult.event.start_timestamp ?? 0, now + 60)
    },
  )

  it.prop(
    "任意异常链与栈帧归一化恒满足数量上限、合法行列号、vendor 标记、上下文裁切与幂等性",
    [
      Schema.Array(RawFrameInputSchema).check(Schema.isMaxLength(110)),
      ProjectRootOptionSchema,
      BaseNowSchema,
    ],
    ([rawFrames, rootRaw, now]) => {
      const projectRoot = rootRaw === "" ? Option.none() : Option.some(rootRaw)
      const input = makeProjectEvent({
        environment: "  prod\u0000  ",
        platform: "  Node  ",
        exception: {
          values: [{ type: "RuntimeError", value: "boom", stacktrace: { frames: rawFrames } }],
        },
      })

      const once = normalize(input, { now, projectRoot })
      const frames = once.event.exception?.values[0]?.stacktrace?.frames ?? []
      assert.isAtMost(frames.length, 100)
      for (const frame of frames) {
        assert.isTrue(frame.filename !== undefined || frame.abs_path !== undefined)
        if (frame.lineno !== undefined) assert.isAbove(frame.lineno, 0)
        if (frame.colno !== undefined) assert.isAtLeast(frame.colno, 0)
        if (frame.function !== undefined) {
          assert.notStrictEqual(frame.function, "")
          assert.notStrictEqual(frame.function, "?")
        }
        if (frame.context_line !== undefined) assert.isAtMost(frame.context_line.length, 256)
        if (frame.pre_context !== undefined) {
          assert.isAtMost(frame.pre_context.length, 5)
          for (const line of frame.pre_context) assert.isAtMost(line.length, 256)
        }
        if (frame.post_context !== undefined) {
          assert.isAtMost(frame.post_context.length, 5)
          for (const line of frame.post_context) assert.isAtMost(line.length, 256)
        }
        const location = frame.filename ?? frame.abs_path ?? ""
        if (VENDOR_MARKERS.some((marker) => location.includes(marker))) {
          assert.strictEqual(frame.in_app, false)
        }
      }

      const twice = normalize(once, { now, projectRoot })
      assert.deepStrictEqual(twice, once, "同选项二次 normalize 应保持幂等")
    },
  )

  it("保留 raw 未知 SDK 字段、按子键合并 contexts、完整保留 user 子键并仅对 raw 脱敏", () => {
    const input = makeProjectEvent(
      {
        environment: "  prod\u0000-cn  ",
        release: "web@2.1.0\u0007",
        platform: "  JavaScript  ",
        contexts: {
          trace: {
            trace_id: "ABCDEF0123456789ABCDEF0123456789",
            span_id: "802d57e1fa6d710d",
          },
        },
        user: {
          id: "u-1",
          username: "alice",
          email: "alice@example.com",
          ip_address: "203.0.113.5",
        },
        exception: {
          values: [
            {
              type: "Error",
              value: "failed with token",
              stacktrace: {
                frames: [
                  {
                    filename: "src/app.ts",
                    abs_path: "/Users/alice/repo/src/app.ts",
                    function: "run",
                    lineno: 10,
                    in_app: true,
                  },
                ],
              },
            },
          ],
        },
      },
      {
        contexts: {
          trace: { trace_id: "ABCDEF0123456789ABCDEF0123456789" },
          runtime: { name: "node", version: "24.0.0" },
        },
        user: {
          id: "u-1",
          username: "alice",
          segment: "enterprise",
        },
        breadcrumbs: [{ message: "Bearer secret_token_123456" }],
        tags: { region: "cn-east" },
        extra: { password: "hunter2" },
      },
    )

    const result = normalize(input, { now: 1_700_000_000, projectRoot: Option.none() })

    assert.strictEqual(result.raw.version, RAW_EVENT_VERSION)
    assert.strictEqual(result.event.environment, "prod -cn")
    assert.strictEqual(result.event.release, "web@2.1.0")
    assert.strictEqual(result.event.platform, "javascript")
    assert.deepStrictEqual(result.event.contexts, {
      trace: {
        trace_id: "abcdef0123456789abcdef0123456789",
        span_id: "802d57e1fa6d710d",
      },
    })

    assert.deepStrictEqual(result.raw.contexts, {
      runtime: { name: "node", version: "24.0.0" },
      trace: {
        trace_id: "abcdef0123456789abcdef0123456789",
        span_id: "802d57e1fa6d710d",
      },
    })
    assert.deepStrictEqual(result.raw.user, {
      id: "u-1",
      username: "alice",
      segment: "enterprise",
    })
    assert.deepStrictEqual(result.raw.tags, { region: "cn-east" })
    assert.deepStrictEqual(result.raw.extra, { password: REDACTED_TEXT })
    assert.deepStrictEqual(result.raw.breadcrumbs, [{ message: `Bearer ${REDACTED_TEXT}` }])

    assert.strictEqual(
      result.event.exception?.values[0]?.stacktrace?.frames[0]?.abs_path,
      "/Users/alice/repo/src/app.ts",
      "event 投影保留原始未脱敏路径供归组与标题使用",
    )
    assert.deepStrictEqual(
      result.raw.exception,
      {
        values: [
          {
            type: "Error",
            value: "failed with token",
            stacktrace: {
              frames: [
                {
                  filename: "src/app.ts",
                  abs_path: `/Users/${REDACTED_TEXT}/repo/src/app.ts`,
                  function: "run",
                  lineno: 10,
                  in_app: true,
                },
              ],
            },
          },
        ],
      },
      "落库 raw 中的栈帧用户路径应脱敏",
    )
  })

  it("无效 trace_id 被丢弃且仅从 raw.contexts 移除 trace 而保留其它上下文", () => {
    const input = makeProjectEvent(
      {
        contexts: { trace: { trace_id: "not-32-hex", span_id: "span-1" } },
      },
      {
        contexts: {
          trace: { trace_id: "not-32-hex" },
          os: { name: "Linux" },
        },
      },
    )
    const normalized = normalize(input, { now: 1_700_000_000, projectRoot: Option.none() })
    assert.deepStrictEqual(normalized.event.contexts, { trace: { span_id: "span-1" } })

    const noTrace = normalize(
      makeProjectEvent({}, { contexts: { trace: { trace_id: "stale" }, os: { name: "Linux" } } }),
      { now: 1_700_000_000, projectRoot: Option.none() },
    )
    assert.deepStrictEqual(noTrace.raw.contexts, { os: { name: "Linux" } })
  })

  it("消息模板格式化、formatted 优先、超长截断至 8192 与空消息丢弃", () => {
    const rendered = normalize(
      makeProjectEvent({
        message: {
          template: "user %s paid %d%% payload=%j",
          params: ["alice", 50, { ok: true }],
        },
      }),
      { now: 1_700_000_000, projectRoot: Option.none() },
    )
    assert.deepStrictEqual(rendered.event.message, {
      template: "user %s paid %d%% payload=%j",
      formatted: 'user alice paid 50% payload={"ok":true}',
      params: ["alice", 50, { ok: true }],
    })

    const missingParam = normalize(
      makeProjectEvent({
        message: { template: "a=%s b=%s", params: ["only-one"] },
      }),
      { now: 1_700_000_000, projectRoot: Option.none() },
    )
    assert.strictEqual(missingParam.event.message?.template, "a=%s b=%s")
    assert.isUndefined(missingParam.event.message?.formatted)

    const longMessage = normalize(makeProjectEvent({ message: { formatted: "x".repeat(9000) } }), {
      now: 1_700_000_000,
      projectRoot: Option.none(),
    })
    assert.strictEqual(longMessage.event.message?.formatted?.length, 8192)

    const blankMessage = normalize(makeProjectEvent({ message: { formatted: "   \u0000  " } }), {
      now: 1_700_000_000,
      projectRoot: Option.none(),
    })
    assert.isUndefined(blankMessage.event.message)
  })

  it("异常与栈帧归一化：数量截断、路径剥离、未知函数清空、非法行列号丢弃、vendor 标非 in_app 与上下文裁切", () => {
    const manyFrames: Frame[] = Array.from({ length: 120 }, (_, index) => ({
      filename: `src/f${index}.ts`,
      lineno: index + 1,
      in_app: true,
    }))
    manyFrames.push(
      {
        filename: "file://C:\\repo\\app\\src\\checkout.ts",
        abs_path: "C:\\repo\\app\\src\\checkout.ts",
        function: "?",
        lineno: 0,
        colno: -1,
        in_app: true,
        context_line: "a".repeat(300),
        pre_context: ["1", "2", "3", "4", "5", "6"],
        post_context: ["a", "b", "c", "d", "e", "f"],
      },
      {
        filename: "C:\\repo\\app\\node_modules\\pkg\\index.js",
        function: "wrap",
        lineno: 9,
        colno: 0,
        in_app: true,
      },
    )

    const manyValues = Array.from({ length: 12 }, (_, index) => ({
      type: `Err${index}`,
      value: `detail ${index}`,
      ...(index === 11 ? { stacktrace: { frames: manyFrames } } : {}),
    }))

    const normalized = normalize(makeProjectEvent({ exception: { values: manyValues } }), {
      now: 1_700_000_000,
      projectRoot: Option.some("C:\\repo\\app\\"),
    })

    const values = normalized.event.exception?.values
    assert.isDefined(values)
    assert.strictEqual(values.length, 10, "异常链应保留末尾 10 条")
    assert.strictEqual(values[0]?.type, "Err2")

    const frames = values[9]?.stacktrace?.frames
    assert.isDefined(frames)
    assert.strictEqual(frames.length, 100, "栈帧应保留末尾 100 帧")

    const appFrame = frames[98]
    assert.isDefined(appFrame)
    assert.strictEqual(appFrame.filename, "src/checkout.ts")
    assert.strictEqual(appFrame.abs_path, "src/checkout.ts")
    assert.isUndefined(appFrame.function, "未知函数 ? 应清空")
    assert.isUndefined(appFrame.lineno, "lineno <= 0 应丢弃")
    assert.isUndefined(appFrame.colno, "colno < 0 应丢弃")
    assert.strictEqual(appFrame.context_line?.length, 256)
    assert.strictEqual(appFrame.pre_context?.length, 5)
    assert.strictEqual(appFrame.post_context?.length, 5)

    const vendorFrame = frames[99]
    assert.isDefined(vendorFrame)
    assert.strictEqual(vendorFrame.filename, "node_modules/pkg/index.js")
    assert.strictEqual(vendorFrame.colno, 0)
    assert.strictEqual(vendorFrame.in_app, false, "vendor 帧即使上报 in_app=true 也应强制为 false")
  })
})

describe("describe 与 eventColumns 领域投影边界", () => {
  it.prop(
    "describe 对任意事件恒产出非空、无连续空白且长度不超过 201 的标题",
    [
      Schema.Literals(EVENT_TYPE_VALUES),
      Schema.UndefinedOr(Schema.String.check(Schema.isMaxLength(260))),
      Schema.UndefinedOr(Schema.String.check(Schema.isMaxLength(260))),
      Schema.UndefinedOr(Schema.String.check(Schema.isMaxLength(260))),
    ],
    ([type, excType, excValue, transaction]) => {
      const event: Event = {
        type,
        event_id: EVENT_ID,
        timestamp: 1_700_000_000,
        ...(transaction === undefined ? {} : { transaction }),
        ...(excType === undefined && excValue === undefined
          ? {}
          : {
              exception: {
                values: [
                  {
                    ...(excType === undefined ? {} : { type: excType }),
                    ...(excValue === undefined ? {} : { value: excValue }),
                  },
                ],
              },
            }),
      }
      const descriptor = describeEvent(event)
      assert.isAbove(descriptor.title.length, 0)
      assert.isAtMost(descriptor.title.length, 201)
      assert.isFalse(/\s{2,}/u.test(descriptor.title))
    },
  )

  it.prop(
    "eventColumns 对多种 tags 形态恒输出非空小写键与有界长度值",
    [
      Schema.Literals(["object", "tuples", "records"]),
      Schema.Array(
        Schema.Tuple([Schema.String.check(Schema.isMaxLength(240)), TagValueInputSchema]),
      ).check(Schema.isMaxLength(10)),
    ],
    ([shape, pairs]) => {
      const tags =
        shape === "object"
          ? Object.fromEntries(pairs)
          : shape === "tuples"
            ? pairs
            : pairs.map(([key, value]) => ({ key, value }))
      const raw: RawEvent = { tags }
      const columns = eventColumns(raw)
      for (const [key, value] of Object.entries(columns.tags)) {
        assert.isAbove(key.length, 0)
        assert.isAtMost(key.length, 200)
        assert.strictEqual(key, key.toLowerCase())
        assert.isAbove(value.length, 0)
        assert.isAtMost(value.length, 200)
      }
    },
  )

  it("describe 优先末尾异常与末尾 in_app 帧位置、超 200 字截断加省略号、空事件兜底类型名", () => {
    const withException = describeEvent({
      type: "error",
      event_id: EVENT_ID,
      timestamp: 1_700_000_000,
      exception: {
        values: [
          { type: "CauseError", value: "inner" },
          {
            type: "CheckoutError",
            value: "x".repeat(250),
            stacktrace: {
              frames: [
                { filename: "src/early.ts", function: "early", lineno: 5, in_app: true },
                { filename: "src/main.ts", function: "submit", lineno: 42, in_app: true },
                { filename: "node:internal/process", function: "tick", lineno: 1, in_app: false },
              ],
            },
          },
        ],
      },
    })
    assert.isTrue(withException.title.endsWith("…"))
    assert.strictEqual(withException.title.length, 201)
    assert.deepStrictEqual(
      withException.location,
      Option.some({ filename: "src/main.ts", function: "submit", lineno: 42 }),
    )

    const fallback = describeEvent({
      type: "error",
      event_id: EVENT_ID,
      timestamp: 1_700_000_000,
    })
    assert.strictEqual(fallback.title, "error 事件")
    assert.isTrue(Option.isNone(fallback.location))
  })

  it("eventColumns 按约定优先级投影 user、transaction、os、browser、device 与 url 并截断超长列", () => {
    assert.deepStrictEqual(
      eventColumns({
        user: { username: "alice", email: "a@b.com", id: "u1", ip_address: "1.1.1.1" },
      }).user,
      Option.some("alice"),
    )
    assert.deepStrictEqual(
      eventColumns({
        user: { email: "a@b.com", id: "u1", ip_address: "1.1.1.1" },
      }).user,
      Option.some("a@b.com"),
    )
    assert.deepStrictEqual(
      eventColumns({ user: { id: "u1", ip_address: "1.1.1.1" } }).user,
      Option.some("u1"),
    )
    assert.deepStrictEqual(
      eventColumns({ user: { ip_address: "1.1.1.1" } }).user,
      Option.some("1.1.1.1"),
    )

    const full = eventColumns({
      transaction: "POST /checkout",
      request: { url: "https://shop.example/checkout" },
      contexts: {
        os: { name: "Linux", version: "6.8" },
        browser: { name: "Chrome", version: "131.0" },
        device: { model: "Pixel 9", brand: "Google" },
      },
    })
    assert.deepStrictEqual(full.transaction, Option.some("POST /checkout"))
    assert.deepStrictEqual(full.url, Option.some("https://shop.example/checkout"))
    assert.deepStrictEqual(full.os, Option.some("Linux 6.8"))
    assert.deepStrictEqual(full.browser, Option.some("Chrome 131.0"))
    assert.deepStrictEqual(full.device, Option.some("Pixel 9"))
    assert.isTrue(Option.isNone(full.user))

    const fallback = eventColumns({
      request: { url: `https://shop.example/${"a".repeat(250)}` },
      contexts: { device: { family: "iPhone", model: "iPhone 16", brand: "Apple" } },
    })
    assert.isTrue(Option.isSome(fallback.transaction))
    if (Option.isSome(fallback.transaction)) {
      assert.strictEqual(fallback.transaction.value.length, 201)
      assert.isTrue(fallback.transaction.value.endsWith("…"))
    }
    assert.deepStrictEqual(fallback.device, Option.some("iPhone"))
  })
})
