import type { Contexts, Event, ProjectEvent, RawEvent } from "@watchpost/events/interfaces"
import { Option, Predicate } from "effect"

import {
  normalizeContexts,
  normalizeEnvironment,
  normalizePlatform,
  normalizeRelease,
} from "./event/fields.ts"
import { clampTimestamp } from "./event/timestamp.ts"
import { normalizeException } from "./exception/value.ts"
import { normalizeMessage } from "./message/sanitize.ts"
import { scrubEvent } from "./scrub/scrub.ts"

export type NormalizeOptions = {
  readonly now: number
  readonly projectRoot: Option.Option<string>
}

const CANONICAL_KEYS = [
  "type",
  "event_id",
  "timestamp",
  "level",
  "platform",
  "environment",
  "release",
  "message",
  "exception",
] as const

const present = <A>(option: Option.Option<A>, key: string): Record<string, A> =>
  Option.match(option, {
    onNone: () => ({}),
    onSome: (value) => ({ [key]: value }),
  })

const rawContexts = (raw: RawEvent): Record<string, unknown> =>
  Predicate.isObject(raw.contexts) && !Array.isArray(raw.contexts) ? { ...raw.contexts } : {}

const mergeContexts = (raw: RawEvent, contexts: Option.Option<Contexts>): RawEvent["contexts"] => {
  const existing = rawContexts(raw)
  const trace = Option.getOrUndefined(Option.map(contexts, (value) => value.trace))
  if (trace !== undefined) return { ...existing, trace }
  const { trace: _dropped, ...rest } = existing
  return Object.keys(rest).length === 0 ? undefined : rest
}

const patchRaw = (raw: RawEvent, event: Event, contexts: Option.Option<Contexts>): RawEvent => {
  const patched: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(raw)) {
    if (!(CANONICAL_KEYS as readonly string[]).includes(key)) patched[key] = value
  }
  for (const key of CANONICAL_KEYS) {
    const value = event[key]
    if (value !== undefined) patched[key] = value
  }
  const merged = mergeContexts(raw, contexts)
  if (merged === undefined) delete patched.contexts
  else patched.contexts = merged
  return patched
}

export const normalize = (input: ProjectEvent, options: NormalizeOptions): ProjectEvent => {
  const source = input.event
  const contexts = normalizeContexts(Option.fromUndefinedOr(source.contexts))
  const event: Event = {
    type: source.type,
    event_id: source.event_id,
    timestamp: clampTimestamp(source.timestamp, options.now),
    ...present(normalizeEnvironment(Option.fromUndefinedOr(source.environment)), "environment"),
    ...present(normalizeRelease(Option.fromUndefinedOr(source.release)), "release"),
    ...present(normalizePlatform(Option.fromUndefinedOr(source.platform)), "platform"),
    ...present(normalizeMessage(Option.fromUndefinedOr(source.message)), "message"),
    ...present(
      normalizeException(Option.fromUndefinedOr(source.exception), options.projectRoot),
      "exception",
    ),
    ...present(contexts, "contexts"),
    ...present(Option.fromUndefinedOr(source.user), "user"),
    ...present(Option.fromUndefinedOr(source.fingerprint), "fingerprint"),
    ...present(Option.fromUndefinedOr(source.level), "level"),
  }
  return {
    project_id: input.project_id,
    event,
    raw: scrubEvent(patchRaw(input.raw, event, contexts)),
  }
}
