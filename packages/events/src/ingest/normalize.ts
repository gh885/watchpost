import type { ProjectEvent } from "@watchpost/events/interfaces"
import { Option } from "effect"
import {
  normalizeContexts,
  normalizeEnvironment,
  normalizePlatform,
  normalizeRelease,
} from "./event/fields.ts"
import { clampTimestamp } from "./event/timestamp.ts"
import { normalizeException } from "./exception/value.ts"
import { normalizeMessage } from "./message/sanitize.ts"

export type NormalizeOptions = {
  readonly now: number
  readonly projectRoot: Option.Option<string>
}

export const normalize = (event: ProjectEvent, options: NormalizeOptions): ProjectEvent => {
  const source = event.event
  const environment = normalizeEnvironment(Option.fromUndefinedOr(source.environment))
  const release = normalizeRelease(Option.fromUndefinedOr(source.release))
  const platform = normalizePlatform(Option.fromUndefinedOr(source.platform))
  const message = normalizeMessage(Option.fromUndefinedOr(source.message))
  const exception = normalizeException(
    Option.fromUndefinedOr(source.exception),
    options.projectRoot,
  )
  const contexts = normalizeContexts(Option.fromUndefinedOr(source.contexts))

  return {
    project_id: event.project_id,
    event: {
      type: source.type,
      event_id: source.event_id,
      timestamp: clampTimestamp(source.timestamp, options.now),
      ...Option.match(environment, {
        onNone: () => ({}),
        onSome: (value) => ({ environment: value }),
      }),
      ...Option.match(release, {
        onNone: () => ({}),
        onSome: (value) => ({ release: value }),
      }),
      ...Option.match(platform, {
        onNone: () => ({}),
        onSome: (value) => ({ platform: value }),
      }),
      ...Option.match(message, {
        onNone: () => ({}),
        onSome: (value) => ({ message: value }),
      }),
      ...Option.match(exception, {
        onNone: () => ({}),
        onSome: (value) => ({ exception: value }),
      }),
      ...Option.match(contexts, {
        onNone: () => ({}),
        onSome: (value) => ({ contexts: value }),
      }),
      ...Option.match(Option.fromUndefinedOr(source.user), {
        onNone: () => ({}),
        onSome: (value) => ({ user: value }),
      }),
      ...Option.match(Option.fromUndefinedOr(source.fingerprint), {
        onNone: () => ({}),
        onSome: (value) => ({ fingerprint: value }),
      }),
      ...Option.match(Option.fromUndefinedOr(source.level), {
        onNone: () => ({}),
        onSome: (value) => ({ level: value }),
      }),
    },
  }
}
