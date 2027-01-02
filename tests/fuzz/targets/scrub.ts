import { isDeepStrictEqual } from "node:util"

import { normalize, type Event, type ProjectEvent, type RawEvent } from "@watchpost/events"
import { makeProjectEvent } from "@watchpost/testing/events"
import { decodeEventId, projectId } from "@watchpost/testing/ids"
import { Option } from "effect"

import type { FuzzTarget } from "../engine/target.ts"

const encoder = new TextEncoder()
const decoder = new TextDecoder("utf-8", { fatal: false })
const encode = (value: string): Uint8Array => encoder.encode(value)

const PROJECT_ID = projectId("proj-fuzz")
const EVENT_ID = decodeEventId("0123456789abcdef0123456789abcdef")

const BASE_EVENT: Event = makeProjectEvent({
  projectId: PROJECT_ID,
  eventId: EVENT_ID,
  timestamp: 1_700_000_000,
}).event

const withRaw = (raw: RawEvent): ProjectEvent => ({
  project_id: PROJECT_ID,
  event: BASE_EVENT,
  raw,
})

const makeDeepJson = (depth: number): string =>
  `${'{"a":'.repeat(depth)}"Bearer secret"${"}".repeat(depth)}`

const makeSeeds = (): readonly Uint8Array[] => [
  encode("Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.sig"),
  encode("https://admin:supersecret@db.internal:5432/app?token=abc"),
  encode("C:\\Users\\alice\\secrets.txt /home/bob/app/main.ts"),
  encode("-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG\n-----END PRIVATE KEY-----"),
  encode("session=abc123; csrf_token=xyz; theme=dark; __session=secret"),
  encode("card 4111-1111-1111-1111 ssn 123-45-6789 iban DE89370400440532013000"),
  encode("-----BEGIN PRIVATE KEY-----\n".repeat(40)),
  encode(`${"a".repeat(2000)}/profiles/user`),
  encode("4111-".repeat(400)),
  encode(
    JSON.stringify({
      password: "secret",
      headers: [
        ["Cookie", "session=topsecret; ok=1"],
        ["Authorization", "Bearer tok123"],
        ["User-Agent", "Mozilla/5.0 /Users/alice"],
      ],
      tags: [["api_key", "k123"]],
      debug_meta: { images: [{ code_file: "/Users/alice/app.js" }] },
      extra: { nested: { url: "https://u:p@example.com" } },
    }),
  ),
  encode(`${"4111-".repeat(400)}//u:p@h/profiles/x`),
  encode(makeDeepJson(120)),
  Uint8Array.of(250, 250, ...encode("Bearer secret")),
  new Uint8Array(0),
]

const DICTIONARY: readonly Uint8Array[] = [
  encode("Bearer "),
  encode("eyJ"),
  encode("-----BEGIN PRIVATE KEY-----"),
  encode("-----END PRIVATE KEY-----"),
  encode("profiles/"),
  encode("C:\\Users\\"),
  encode("/home/"),
  encode("documents and settings\\"),
  encode("session="),
  encode("csrf_token="),
  encode("password"),
  encode("cookie"),
  encode("http://u:p@h/"),
  encode("debug_meta"),
  encode("headers"),
  encode("tags"),
  encode('{"a":'),
  encode("}"),
  encode("["),
  encode("]"),
]

const isPlainRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const buildNestedTree = (seedBytes: Uint8Array): RawEvent => {
  const depth = Math.min((seedBytes[1] ?? 0) * 24 + 1, 6000)
  const leaf = decoder.decode(seedBytes.subarray(2))
  let current: unknown = leaf
  for (let i = 0; i < depth; i++) {
    current = i % 3 === 0 ? [current] : { k: current }
  }
  return { extra: { tree: current } }
}

const runScrub = (input: Uint8Array): void => {
  const text = decoder.decode(input)
  const options = {
    now: 1_700_000_000,
    projectRoot: Option.some("/app"),
    ingress: Option.none(),
  }

  const rawFromText: RawEvent = {
    extra: { payload: text },
    request: {
      headers: [
        ["Cookie", text],
        ["Authorization", text],
        ["X-Custom", text],
      ],
    },
    contexts: { custom: { note: text } },
    tags: [["custom", text]],
  }

  const first = normalize(withRaw(rawFromText), options)
  const second = normalize(first, options)
  if (!isDeepStrictEqual(first.raw, second.raw)) {
    throw new Error("脱敏归一化不满足幂等性")
  }

  try {
    const parsed: unknown = JSON.parse(text)
    if (isPlainRecord(parsed)) {
      normalize(withRaw(parsed), options)
    }
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error
  }

  if (input.byteLength >= 2 && (input[0] ?? 0) >= 240) {
    const deep = buildNestedTree(input)
    normalize(withRaw(deep), options)
  }
}

export const scrubTarget: FuzzTarget = {
  name: "scrub",
  description: "PII 脱敏正则集（ReDoS）与任意嵌套 RawEvent 递归遍历（normalize / scrubEvent）",
  scopePrefixes: ["packages/events/src/"],
  seeds: makeSeeds,
  dictionary: DICTIONARY,
  timeoutMs: 120,
  maxInputBytes: 32_768,
  run: runScrub,
}
