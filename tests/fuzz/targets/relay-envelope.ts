import { readFileSync } from "node:fs"
import { resolve } from "node:path"

import { decodeEvent, parseEnvelope } from "@watchpost/envelope"
import { Cause, Effect, Exit, Result } from "effect"
import { SecureRandom } from "effect/crypto"
import { HttpServerRequest } from "effect/http"

import { readSentryAuth } from "../../../apps/relay/src/envelope/auth.ts"
import { readClientReports } from "../../../apps/relay/src/envelope/client-report.ts"
import type { FuzzTarget } from "../engine/target.ts"

const encoder = new TextEncoder()
const decoder = new TextDecoder("utf-8", { fatal: false })
const encode = (value: string): Uint8Array => encoder.encode(value)
const FIXTURE_DIR = resolve(import.meta.dirname, "../../fixtures/envelope")

const loadFixture = (name: string): Uint8Array =>
  new Uint8Array(readFileSync(resolve(FIXTURE_DIR, name)))

const makeSeeds = (): readonly Uint8Array[] => [
  loadFixture("browser-sdk-multi-item.envelope"),
  loadFixture("node-sdk-chained-error.envelope"),
  encode(
    '{"event_id":"0123456789abcdef0123456789abcdef"}\n{"type":"event"}\n{"event_id":"0123456789abcdef0123456789abcdef","message":"hello","level":"error"}\n',
  ),
  encode(
    '{"event_id":"0123456789abcdef0123456789abcdef"}\n{"type":"transaction","length":105}\n{"type":"transaction","transaction":"/api","start_timestamp":1700000000,"timestamp":1700000001,"spans":[]}\n',
  ),
  encode(
    '{}\n{"type":"client_report"}\n{"timestamp":1700000000,"discarded_events":[{"reason":"queue_overflow","category":"error","quantity":3}]}\n',
  ),
  encode('{}\n{"type":"event","length":999999999999999}\n{}\n'),
  encode('Sentry sentry_version=7, sentry_key="abc\\"def", sentry_client=sentry.js/1.0'),
  encode('{"__proto__":{"polluted":true}}\n{"type":"event"}\n{"__proto__":{"x":1}}\n'),
  new Uint8Array(0),
]

const DICTIONARY: readonly Uint8Array[] = [
  encode("\n"),
  encode("\r\n"),
  encode('{"event_id":"'),
  encode('{"type":"event"'),
  encode('{"type":"transaction"'),
  encode('{"type":"client_report"'),
  encode('"length":'),
  encode('"discarded_events":['),
  encode('"reason":"'),
  encode('"category":"'),
  encode('"quantity":'),
  encode("Sentry sentry_version=7, sentry_key="),
  encode('\\"'),
  encode("__proto__"),
  encode("constructor"),
]

const toSafeHeaderValue = (raw: string): string =>
  raw.slice(0, 512).replaceAll(/[^\t\x20-\x7e]/gu, "")

const runRelayEnvelope = (input: Uint8Array): void => {
  const parsed = parseEnvelope(input)
  if (Result.isFailure(parsed)) {
    const { offset } = parsed.failure
    if (!Number.isInteger(offset) || offset < 0 || offset > input.byteLength) {
      throw new Error(`parseEnvelope 返回非法 offset: ${offset} (byteLength=${input.byteLength})`)
    }
  } else {
    const envelope = parsed.success
    const decodedExit = Effect.runSyncExit(
      decodeEvent(envelope).pipe(Effect.provide(SecureRandom.layerWebCrypto)),
    )
    if (Exit.isFailure(decodedExit) && Cause.hasDies(decodedExit.cause)) {
      throw new Error(`decodeEvent 出现未捕获异常: ${Cause.pretty(decodedExit.cause)}`)
    }
    const reports = readClientReports(envelope)
    for (const report of reports) {
      if (!Number.isSafeInteger(report.quantity) || report.quantity <= 0) {
        throw new Error(`readClientReports 返回非法 quantity: ${report.quantity}`)
      }
    }
  }

  const text = decoder.decode(input.subarray(0, 512))
  const headerValue = toSafeHeaderValue(text)
  const queryValue = encodeURIComponent(text.slice(0, 128))
  const request = HttpServerRequest.fromWeb(
    new Request(`http://localhost/api/1/envelope/?sentry_key=${queryValue}`, {
      method: "POST",
      headers: headerValue === "" ? {} : { "x-sentry-auth": headerValue },
    }),
  )
  const authExit = Effect.runSyncExit(readSentryAuth(request))
  if (Exit.isFailure(authExit) && Cause.hasDies(authExit.cause)) {
    throw new Error(`readSentryAuth 出现未捕获异常: ${Cause.pretty(authExit.cause)}`)
  }
}

export const relayEnvelopeTarget: FuzzTarget = {
  name: "relay-envelope",
  description: "Relay 协议解帧、事件解码、Client Report 与 X-Sentry-Auth 鉴权头解析",
  scopePrefixes: ["packages/envelope/src/", "apps/relay/src/envelope/"],
  seeds: makeSeeds,
  dictionary: DICTIONARY,
  timeoutMs: 120,
  maxInputBytes: 65_536,
  run: runRelayEnvelope,
}
