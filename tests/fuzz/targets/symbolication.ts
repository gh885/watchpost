import { readFileSync } from "node:fs"
import { resolve } from "node:path"

import {
  isSymbolicated,
  SYMBOLICATION_ISSUE_VALUES,
  symbolicateStacktrace,
  type BundleSource,
  type DebugImage,
  type Frame,
} from "@watchpost/ingest/symbolication"
import { Option } from "effect"

import type { FuzzTarget } from "../engine/target.ts"

const encoder = new TextEncoder()
const encode = (value: string): Uint8Array => encoder.encode(value)
const FIXTURE_DIR = resolve(import.meta.dirname, "../../fixtures/symbolication")
const DEBUG_ID = "11111111-2222-3333-4444-555555555555"
const VALID_ISSUES = new Set<string>(SYMBOLICATION_ISSUE_VALUES)

const packSeed = (
  lineno: number,
  colno: number,
  mapBytes: Uint8Array,
  sourceBytes?: Uint8Array,
) => {
  const sep = sourceBytes === undefined ? 0 : 1
  const tailLen = sourceBytes === undefined ? 0 : sourceBytes.byteLength
  const out = new Uint8Array(8 + mapBytes.byteLength + sep + tailLen)
  const view = new DataView(out.buffer)
  view.setInt32(0, lineno, true)
  view.setInt32(4, colno, true)
  out.set(mapBytes, 8)
  if (sourceBytes !== undefined) {
    out[8 + mapBytes.byteLength] = 0
    out.set(sourceBytes, 8 + mapBytes.byteLength + 1)
  }
  return out
}

const loadFixture = (name: string): Uint8Array =>
  new Uint8Array(readFileSync(resolve(FIXTURE_DIR, name)))

const makeSeeds = (): readonly Uint8Array[] => {
  const standard = loadFixture("standard.js.map")
  const embedded = loadFixture("embedded.js.map")
  const indexed = loadFixture("indexed.js.map")
  const malformed = loadFixture("malformed.js.map")
  const file1 = loadFixture("file1.js")

  return [
    packSeed(1, 1, standard, file1),
    packSeed(1, 1, embedded),
    packSeed(1, 1, indexed, file1),
    packSeed(1, 1, malformed),
    packSeed(0, 0, standard, file1),
    packSeed(-1, -5, standard, file1),
    packSeed(100_000, 100_000, indexed),
    packSeed(
      1,
      1,
      encode(
        '{"version":3,"sections":[{"offset":{"line":0,"column":0},"map":{"version":3,"sources":["a.js"],"names":[],"mappings":"AAAA"}}]}',
      ),
    ),
    packSeed(
      1,
      1,
      encode('{"version":3,"sources":["a.ts"],"names":[],"mappings":";;;;;;;;;;AAAA"}'),
    ),
    new Uint8Array(0),
  ]
}

const DICTIONARY: readonly Uint8Array[] = [
  encode('"version":3'),
  encode('"sources":['),
  encode('"names":['),
  encode('"mappings":"'),
  encode('"sourcesContent":['),
  encode('"sections":['),
  encode('"offset":{"line":'),
  encode('"column":'),
  encode('"map":{'),
  encode("AAAA"),
  encode(";;;;"),
  encode("null"),
  Uint8Array.of(0),
]

const runSymbolication = (input: Uint8Array): void => {
  let lineno = 1
  let colno = 1
  let payload = input
  if (input.byteLength >= 8) {
    const view = new DataView(input.buffer, input.byteOffset, 8)
    lineno = view.getInt32(0, true)
    colno = view.getInt32(4, true)
    payload = input.subarray(8)
  }

  const splitAt = payload.indexOf(0)
  const mapBytes = splitAt === -1 ? payload : payload.subarray(0, splitAt)
  const sourceBytes =
    splitAt === -1 ? encode("const x = 1\nconst y = 2\n") : payload.subarray(splitAt + 1)

  const bundle: BundleSource = {
    entries: [
      {
        path: "bundle.js.map",
        url: "~/bundle.js.map",
        type: "source_map",
        debugId: Option.some(DEBUG_ID),
      },
      {
        path: "src/app.ts",
        url: "file1.js",
        type: "source",
        debugId: Option.none(),
      },
    ],
    read: (path) => {
      if (path === "bundle.js.map") return Option.some(mapBytes)
      if (path === "src/app.ts") return Option.some(sourceBytes)
      return Option.none()
    },
  }

  const images: readonly DebugImage[] = [
    { codeFile: "https://example.com/bundle.js", debugId: DEBUG_ID },
  ]
  const frames: readonly Frame[] = [
    { abs_path: "https://example.com/bundle.js", filename: "bundle.js", lineno, colno },
    { abs_path: "https://example.com/bundle.js", filename: "bundle.js", lineno: 1, colno: 1 },
    { filename: "unmatched.js", lineno: 1, colno: 1 },
  ]

  const result = symbolicateStacktrace(frames, images, (id) =>
    id === DEBUG_ID ? Option.some(bundle) : Option.none(),
  )

  if (result.frames.length !== frames.length) {
    throw new Error(`帧数不守恒: ${result.frames.length} !== ${frames.length}`)
  }
  for (const issue of result.issues) {
    if (!VALID_ISSUES.has(issue.code)) {
      throw new Error(`非法诊断码: ${issue.code}`)
    }
  }
  for (const frame of result.frames) {
    if (!isSymbolicated(frame)) continue
    if (!Number.isFinite(frame.lineno) || !Number.isFinite(frame.colno)) {
      throw new Error(`符号化坐标非有限数: line=${frame.lineno}, col=${frame.colno}`)
    }
  }
}

export const symbolicationTarget: FuzzTarget = {
  name: "symbolication",
  description: "SourceMap 解析、VLQ/索引段查询与上下文切片（symbolicateStacktrace）",
  scopePrefixes: ["packages/ingest/src/symbolication/"],
  seeds: makeSeeds,
  dictionary: DICTIONARY,
  timeoutMs: 150,
  maxInputBytes: 65_536,
  run: runSymbolication,
}
