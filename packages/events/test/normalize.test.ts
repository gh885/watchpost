import { assert, describe, it } from "@effect/vitest"
import {
  EventIdSchema,
  RAW_EVENT_VERSION,
  type Event,
  type Frame,
  type ProjectEvent,
} from "@watchpost/events/interfaces"
import { ProjectIdSchema } from "@watchpost/projects"
import { Option, Schema } from "effect"

import { describe as describeEvent, eventColumns, normalize } from "../src/index.ts"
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

describe("normalize 归一化与 raw 合并/脱敏不变量", () => {
  it.prop(
    "超过 now + 60 秒的未来时间戳一律夹至 now，60 秒内与历史时间保持原值",
    [
      Schema.Int.check(Schema.isBetween({ minimum: 1_600_000_000, maximum: 1_900_000_000 })),
      Schema.Int.check(Schema.isBetween({ minimum: -86_400, maximum: 86_400 })),
    ],
    ([now, delta]) => {
      const timestamp = now + delta
      const result = normalize(makeProjectEvent({ timestamp }), {
        now,
        projectRoot: Option.none(),
      })
      const expected = delta > 60 ? now : timestamp
      assert.strictEqual(result.event.timestamp, expected)
      assert.strictEqual(result.raw.timestamp, expected)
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
