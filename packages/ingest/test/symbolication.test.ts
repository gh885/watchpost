import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { fileURLToPath } from "node:url"

import { assert, describe, it } from "@effect/vitest"
import { Option } from "effect"

import {
  isSymbolicated,
  symbolicateStacktrace,
  type BundleEntry,
  type BundleLookup,
  type BundleSource,
  type DebugImage,
  type Frame,
  type SymbolicatedFrame,
} from "../src/symbolication/index.ts"

const encoder = new TextEncoder()

const fixturesDir = resolve(
  fileURLToPath(new URL(".", import.meta.url)),
  "../../../tests/fixtures/symbolication",
)

const readFixture = (name: string): Uint8Array =>
  new Uint8Array(readFileSync(resolve(fixturesDir, name)))

const makeBundle = (
  entries: readonly BundleEntry[],
  files: Readonly<Record<string, Uint8Array>>,
): BundleSource => ({
  entries,
  read: (path) => Option.fromUndefinedOr(files[path]),
})

const makeMapBundle = (
  path: string,
  debugId: string,
  content: Uint8Array,
  extraEntries: readonly BundleEntry[] = [],
  extraFiles: Readonly<Record<string, Uint8Array>> = {},
): BundleSource =>
  makeBundle(
    [
      { path, url: `~/${path}`, type: "source_map", debugId: Option.some(debugId) },
      ...extraEntries,
    ],
    { [path]: content, ...extraFiles },
  )

const expectSymbolicated = (
  frames: readonly Frame[],
  index: number,
  message?: string,
): SymbolicatedFrame => {
  const frame = frames[index]
  assert.isDefined(frame, message)
  if (!isSymbolicated(frame)) assert.fail(message ?? `第 ${String(index)} 帧预期已符号化`)
  return frame
}

describe("symbolicateStacktrace 冻结语料与列号约定回归", () => {
  it("标准 sourcemap 遵守 1-based ↔ 0-based 列号换算并从 bundle 读取外置源码上下文", () => {
    const debugId = "11111111-1111-4111-8111-111111111111"
    const codeFile = "https://cdn.example/assets/file.min.js"
    const bundle = makeBundle(
      [
        {
          path: "_/_/assets/file.min.js.map",
          url: "~/assets/file.min.js.map",
          type: "source_map",
          debugId: Option.some(debugId),
        },
        {
          path: "_/_/assets/foo/file1.js",
          url: "~/assets/foo/file1.js",
          type: "source",
          debugId: Option.none(),
        },
        {
          path: "_/_/assets/foo/file2.js",
          url: "~/assets/foo/file2.js",
          type: "source",
          debugId: Option.none(),
        },
      ],
      {
        "_/_/assets/file.min.js.map": readFixture("standard.js.map"),
        "_/_/assets/foo/file1.js": readFixture("file1.js"),
        "_/_/assets/foo/file2.js": readFixture("file2.js"),
      },
    )

    const frames: readonly Frame[] = [
      { abs_path: codeFile, filename: "ignored.js", lineno: 1, colno: 1 },
      { abs_path: codeFile, lineno: 1, colno: 57, function: "minified" },
      { abs_path: codeFile, lineno: 1, colno: 38 },
      { abs_path: codeFile, lineno: 1, colno: 193 },
    ]
    const images: readonly DebugImage[] = [{ codeFile, debugId }]
    let lookupCount = 0
    const lookup: BundleLookup = (id) => {
      lookupCount += 1
      return id === debugId ? Option.some(bundle) : Option.none()
    }

    const result = symbolicateStacktrace(frames, images, lookup)
    assert.strictEqual(lookupCount, 1, "同一 debugId 的多帧应命中缓存仅查一次 bundle")
    assert.deepStrictEqual(result.issues, [])
    assert.strictEqual(result.frames.length, 4)

    const first = expectSymbolicated(result.frames, 0)
    assert.strictEqual(first.filename, "~/assets/foo/file1.js")
    assert.strictEqual(first.lineno, 1)
    assert.strictEqual(first.colno, 1)
    assert.strictEqual(first.context_line, "function add(a, b) {")
    assert.deepStrictEqual(first.pre_context, [])
    assert.deepStrictEqual(first.post_context, ['  "use strict";', "  return a + b;", "}", ""])

    const middle = expectSymbolicated(result.frames, 1)
    assert.strictEqual(middle.filename, "~/assets/foo/file2.js")
    assert.strictEqual(middle.function, "multiply")
    assert.strictEqual(middle.lineno, 1)
    assert.strictEqual(middle.colno, 10)
    assert.strictEqual(middle.context_line, "function multiply(a, b) {")

    const exact = expectSymbolicated(result.frames, 2)
    assert.strictEqual(exact.filename, "~/assets/foo/file1.js")
    assert.strictEqual(exact.function, "a")
    assert.strictEqual(exact.lineno, 3)
    assert.strictEqual(exact.colno, 9)
    assert.strictEqual(exact.context_line, "  return a + b;")

    const beyondLast = expectSymbolicated(result.frames, 3)
    assert.strictEqual(beyondLast.filename, "~/assets/foo/file2.js")
    assert.strictEqual(beyondLast.function, "e")
    assert.strictEqual(beyondLast.lineno, 10)
    assert.strictEqual(beyondLast.colno, 26)
    assert.strictEqual(beyondLast.context_line, "    Raven.captureException(e);")
  })

  it("内联 sourcesContent 优先于外置源码，正确截 5 行上下文并区分业务帧与 vendor 帧的 in_app", () => {
    const debugId = "22222222-2222-4222-8222-222222222222"
    const codeFile = "https://cdn.example/dist/bundle.min.js"
    const bundle = makeMapBundle(
      "dist/bundle.min.js.map",
      debugId,
      readFixture("embedded.js.map"),
      [
        {
          path: "src/checkout.ts",
          url: "~/src/checkout.ts",
          type: "source",
          debugId: Option.none(),
        },
      ],
      { "src/checkout.ts": encoder.encode("外置源码不应覆盖内联 sourcesContent") },
    )

    const result = symbolicateStacktrace(
      [
        { abs_path: codeFile, lineno: 1, colno: 1 },
        { abs_path: codeFile, lineno: 2, colno: 1 },
      ],
      [{ codeFile, debugId }],
      () => Option.some(bundle),
    )

    assert.deepStrictEqual(result.issues, [])

    const appFrame = expectSymbolicated(result.frames, 0)
    assert.strictEqual(appFrame.filename, "~/src/checkout.ts")
    assert.strictEqual(appFrame.function, "submitOrder")
    assert.strictEqual(appFrame.lineno, 8)
    assert.strictEqual(appFrame.colno, 7)
    assert.strictEqual(appFrame.in_app, true)
    assert.strictEqual(appFrame.context_line, '  if (!id) throw new Error("empty id")')
    assert.deepStrictEqual(appFrame.pre_context, [
      "line 3",
      "line 4",
      "line 5",
      "line 6",
      "export function submitOrder(id: string) {",
    ])
    assert.deepStrictEqual(appFrame.post_context, [
      "  return id",
      "}",
      "line 11",
      "line 12",
      "line 13",
    ])

    const vendorFrame = expectSymbolicated(result.frames, 1)
    assert.strictEqual(vendorFrame.filename, "~/node_modules/helper/index.js")
    assert.strictEqual(vendorFrame.function, "wrap")
    assert.strictEqual(vendorFrame.in_app, false)
  })

  it("支持分段索引 sourcemap（sections）并在不同 section 还原各自源码上下文", () => {
    const debugId = "33333333-3333-4333-8333-333333333333"
    const codeFile = "https://cdn.example/min.js"
    const bundle = makeMapBundle("min.js.map", debugId, readFixture("indexed.js.map"))

    const result = symbolicateStacktrace(
      [
        { abs_path: codeFile, lineno: 1, colno: 2 },
        { abs_path: codeFile, lineno: 2, colno: 2 },
      ],
      [{ codeFile, debugId }],
      () => Option.some(bundle),
    )

    assert.deepStrictEqual(result.issues, [])
    const s0 = expectSymbolicated(result.frames, 0)
    const s1 = expectSymbolicated(result.frames, 1)
    assert.strictEqual(s0.filename, "/the/root/one.js")
    assert.strictEqual(s0.context_line, " ONE.foo = function (bar) {")
    assert.strictEqual(s1.filename, "/the/root/two.js")
    assert.strictEqual(s1.context_line, " TWO.inc = function (n) {")
  })

  it("完整覆盖全部 6 种诊断码闭集与 abs_path 优先匹配语义", () => {
    const idMissingBundle = "44444444-4444-4444-8444-444444444444"
    const idMissingMap = "55555555-5555-4555-8555-555555555555"
    const idInvalidMap = "66666666-6666-4666-8666-666666666666"
    const idNoSource = "77777777-7777-4777-8777-777777777777"

    const bundles: Readonly<Record<string, BundleSource>> = {
      [idMissingMap]: makeBundle([], {}),
      [idInvalidMap]: makeMapBundle("bad.map", idInvalidMap, readFixture("malformed.js.map")),
      [idNoSource]: makeMapBundle("std.map", idNoSource, readFixture("standard.js.map")),
    }

    const frames: readonly Frame[] = [
      { filename: "unmatched.js", lineno: 1, colno: 1 },
      { abs_path: "https://cdn.example/no-lineno.js" },
      { abs_path: "https://cdn.example/missing-bundle.js", lineno: 1, colno: 1 },
      { abs_path: "https://cdn.example/missing-map.js", lineno: 1, colno: 1 },
      { abs_path: "https://cdn.example/invalid-map.js", lineno: 1, colno: 1 },
      { abs_path: "https://cdn.example/no-source.js", lineno: 999, colno: 1 },
      { filename: "https://cdn.example/no-source.js", lineno: 1, colno: 1 },
    ]

    const images: readonly DebugImage[] = [
      { codeFile: "https://cdn.example/no-lineno.js", debugId: idNoSource },
      { codeFile: "https://cdn.example/missing-bundle.js", debugId: idMissingBundle },
      { codeFile: "https://cdn.example/missing-map.js", debugId: idMissingMap },
      { codeFile: "https://cdn.example/invalid-map.js", debugId: idInvalidMap },
      { codeFile: "https://cdn.example/no-source.js", debugId: idNoSource },
    ]

    const result = symbolicateStacktrace(frames, images, (id) =>
      Option.fromUndefinedOr(bundles[id]),
    )

    assert.deepStrictEqual(
      result.issues.map((item) => item.code),
      [
        "frame_without_debug_id",
        "frame_without_debug_id",
        "bundle_missing",
        "sourcemap_missing",
        "sourcemap_invalid",
        "position_not_found",
        "source_missing",
      ],
    )

    const sourceMissingFrame = expectSymbolicated(result.frames, 6, "缺源码时帧位置仍应成功还原")
    assert.strictEqual(sourceMissingFrame.filename, "~/foo/file1.js")
    assert.strictEqual(sourceMissingFrame.lineno, 1)
    assert.strictEqual(sourceMissingFrame.colno, 1)
    assert.strictEqual(sourceMissingFrame.context_line, "")
  })

  it("模糊测试回归：非正行号与 VLQ sourceIndex 越界不会抛出未捕获异常", () => {
    const debugId = "88888888-8888-4888-8888-888888888888"
    const codeFile = "https://cdn.example/fuzz.min.js"
    const outOfBoundsMap = encoder.encode(
      JSON.stringify({
        version: 3,
        file: "bundls",
        sources: ["..p"],
        mappings: "AC,IAAI",
      }),
    )
    const bundle = makeMapBundle("fuzz.map", debugId, outOfBoundsMap)
    const frames: readonly Frame[] = [
      { abs_path: codeFile, lineno: 0, colno: 0 },
      { abs_path: codeFile, lineno: -3, colno: -1 },
      { abs_path: codeFile, lineno: Number.NaN, colno: 1 },
      { abs_path: codeFile, lineno: 1, colno: 1 },
    ]
    const result = symbolicateStacktrace(frames, [{ codeFile, debugId }], (id) =>
      id === debugId ? Option.some(bundle) : Option.none(),
    )
    assert.strictEqual(result.frames.length, 4)
    assert.deepStrictEqual(
      result.issues.map((item) => item.code),
      ["position_not_found", "position_not_found", "position_not_found", "position_not_found"],
    )
  })
})
