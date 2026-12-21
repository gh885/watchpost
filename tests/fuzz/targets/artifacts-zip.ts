import {
  ARTIFACTS_MAX_ARTIFACTS,
  ARTIFACTS_MAX_FILE_BYTES,
  ARTIFACTS_MAX_UNCOMPRESSED_BYTES,
  ChecksumSchema,
} from "@watchpost/artifacts"
import { loadBundle, prepareBundle } from "@watchpost/artifacts/service"
import { Cause, Effect, Exit, Option, Schema } from "effect"
import { zipSync } from "fflate"

import type { FuzzTarget } from "../engine/target.ts"

const encoder = new TextEncoder()
const decoder = new TextDecoder("utf-8", { fatal: false })
const encode = (value: string): Uint8Array => encoder.encode(value)
const FIXED_CHECKSUM = Option.getOrThrow(Schema.decodeOption(ChecksumSchema)("a".repeat(40)))

const makeValidBundle = (): Uint8Array =>
  zipSync({
    "manifest.json": encode(
      JSON.stringify({
        org: "acme",
        project: "web",
        release: "1.0.0",
        files: {
          "files/app.js.map": {
            url: "~/app.js.map",
            type: "source_map",
            headers: { "debug-id": "11111111-2222-3333-4444-555555555555" },
          },
          "files/app.ts": {
            url: "app.ts",
            type: "source",
            headers: {},
          },
        },
      }),
    ),
    "files/app.js.map": encode('{"version":3,"sources":["app.ts"],"names":[],"mappings":"AAAA"}'),
    "files/app.ts": encode("export const run = () => 1\n"),
  })

const makeMultiTypeBundle = (): Uint8Array =>
  zipSync({
    "manifest.json": encode(
      JSON.stringify({
        files: {
          "a.js": { url: "~/a.js", type: "minified_source", headers: {} },
          "b.map": {
            url: "~/b.map",
            type: "source_map",
            headers: { "Debug-Id": "AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE" },
          },
        },
      }),
    ),
    "a.js": encode("console.log(1)"),
    "b.map": encode("{}"),
  })

const makeStructuredSeed = (
  manifestJson: string,
  extraPath: string,
  extraContent: string,
): Uint8Array => {
  const payload = encode(`${manifestJson}\0${extraPath}\0${extraContent}`)
  const out = new Uint8Array(payload.byteLength + 1)
  out[0] = 0
  out.set(payload, 1)
  return out
}

const makeForgedHeaderZip = (): Uint8Array => {
  const payload = new Uint8Array(65_536)
  const raw = zipSync(
    {
      "manifest.json": encode(
        JSON.stringify({
          files: {
            "zeros.bin": { url: "~/zeros.bin", type: "source", headers: {} },
          },
        }),
      ),
      "zeros.bin": payload,
    },
    { level: 9 },
  )
  const forged = raw.slice()
  const view = new DataView(forged.buffer)
  for (let i = 0; i < forged.byteLength - 4; i++) {
    if (view.getUint32(i, true) === payload.byteLength) {
      view.setUint32(i, 16, true)
    }
  }
  return forged
}

const makeSeeds = (): readonly Uint8Array[] => [
  makeValidBundle(),
  makeMultiTypeBundle(),
  makeForgedHeaderZip(),
  makeStructuredSeed(
    JSON.stringify({
      files: {
        "files/app.js.map": {
          url: "~/app.js.map",
          type: "source_map",
          headers: { "debug-id": "11111111-2222-3333-4444-555555555555" },
        },
      },
    }),
    "files/app.js.map",
    '{"version":3,"sources":["a.ts"],"names":[],"mappings":"AAAA"}',
  ),
  makeStructuredSeed(
    '{"files":{"../escape.js":{"url":"~/e.js","type":"source","headers":{}}}}',
    "../escape.js",
    "x",
  ),
  zipSync({ "only.txt": encode("no manifest") }),
  new Uint8Array(0),
  Uint8Array.of(0x50, 0x4b, 0x03, 0x04),
  Uint8Array.of(0x50, 0x4b, 0x05, 0x06, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0),
]

const DICTIONARY: readonly Uint8Array[] = [
  Uint8Array.of(0x50, 0x4b, 0x03, 0x04),
  Uint8Array.of(0x50, 0x4b, 0x01, 0x02),
  Uint8Array.of(0x50, 0x4b, 0x05, 0x06),
  encode("manifest.json"),
  encode('"files":{'),
  encode('"url":"'),
  encode('"type":"source_map"'),
  encode('"type":"source"'),
  encode('"type":"minified_source"'),
  encode('"headers":{"debug-id":"'),
  encode("../"),
  encode("__proto__"),
  Uint8Array.of(0),
]

const buildStructuredZip = (payload: Uint8Array): Uint8Array => {
  const firstSep = payload.indexOf(0)
  if (firstSep === -1) return zipSync({ "manifest.json": payload })
  const manifestBytes = payload.subarray(0, firstSep)
  const rest = payload.subarray(firstSep + 1)
  const secondSep = rest.indexOf(0)
  const entryName =
    secondSep === -1
      ? "entry.js"
      : decoder.decode(rest.subarray(0, secondSep)).slice(0, 128) || "entry.js"
  const entryBytes = secondSep === -1 ? rest : rest.subarray(secondSep + 1)
  const entries: Record<string, Uint8Array> = { "manifest.json": manifestBytes }
  if (entryName !== "manifest.json") entries[entryName] = entryBytes
  return zipSync(entries)
}

const exerciseZip = (zipBytes: Uint8Array): void => {
  const preparedExit = Effect.runSyncExit(prepareBundle(zipBytes, FIXED_CHECKSUM))
  if (Exit.isFailure(preparedExit) && Cause.hasDies(preparedExit.cause)) {
    throw new Error(`prepareBundle 出现未捕获异常: ${Cause.pretty(preparedExit.cause)}`)
  }

  if (Exit.isSuccess(preparedExit)) {
    const prepared = preparedExit.value
    if (prepared.artifactCount > ARTIFACTS_MAX_ARTIFACTS) {
      throw new Error(`artifactCount 超出上限: ${prepared.artifactCount}`)
    }
    if (prepared.artifactCount !== prepared.files.length) {
      throw new Error("artifactCount 与 files.length 不一致")
    }
    if (prepared.size !== zipBytes.byteLength) {
      throw new Error("prepared.size 与输入长度不一致")
    }
  }

  const loaded = loadBundle(zipBytes)
  if (Option.isNone(loaded)) return

  let actualTotal = 0
  const maxEntriesToRead = Math.min(loaded.value.entries.length, 64)
  for (let i = 0; i < maxEntriesToRead; i++) {
    const entry = loaded.value.entries[i]
    if (entry === undefined) continue
    const content = loaded.value.read(entry.path)
    if (Option.isNone(content)) continue
    if (content.value.byteLength > ARTIFACTS_MAX_FILE_BYTES) {
      throw new Error(
        `单文件实际解压大小超出上限: ${entry.path} (${content.value.byteLength} > ${ARTIFACTS_MAX_FILE_BYTES})`,
      )
    }
    actualTotal += content.value.byteLength
    if (Exit.isSuccess(preparedExit) && actualTotal > ARTIFACTS_MAX_UNCOMPRESSED_BYTES) {
      throw new Error(
        `已通过 prepareBundle 校验的 ZIP 实际解压总量超出上限: ${actualTotal} > ${ARTIFACTS_MAX_UNCOMPRESSED_BYTES}`,
      )
    }
  }
}

const verifyPreparedAndLoaded = (input: Uint8Array): void => {
  if (input.byteLength > 0 && (input[0] ?? 1) === 0) {
    exerciseZip(buildStructuredZip(input.subarray(1)))
    return
  }
  exerciseZip(input)
}

export const artifactsZipTarget: FuzzTarget = {
  name: "artifacts-zip",
  description: "ZIP 产物包解析、上限校验与按条目解压（prepareBundle / loadBundle）",
  scopePrefixes: ["packages/artifacts/src/"],
  seeds: makeSeeds,
  dictionary: DICTIONARY,
  timeoutMs: 250,
  maxInputBytes: 65_536,
  maxMemoryDeltaBytes: 64 * 1024 * 1024,
  run: verifyPreparedAndLoaded,
}
