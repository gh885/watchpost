import type { Exception, ExceptionValue } from "@watchpost/events/interfaces"
import { Option } from "effect"

import { normalizeFrames } from "../frames/list.ts"
import { clean } from "../text.ts"

const MAX_VALUES = 10
const MAX_VALUE_LENGTH = 8192

const normalizeValue = (
  value: ExceptionValue,
  projectRoot: Option.Option<string>,
): ExceptionValue => {
  const text = Option.flatMap(Option.fromUndefinedOr(value.value), (entry) => {
    const cleaned = clean(entry, MAX_VALUE_LENGTH)
    return cleaned === "" ? Option.none() : Option.some(cleaned)
  })
  const frames = Option.match(Option.fromUndefinedOr(value.stacktrace), {
    onNone: () => [],
    onSome: (trace) => normalizeFrames(trace.frames, projectRoot),
  })

  return {
    ...Option.match(Option.fromUndefinedOr(value.type), {
      onNone: () => ({}),
      onSome: (type) => ({ type }),
    }),
    ...Option.match(Option.fromUndefinedOr(value.mechanism), {
      onNone: () => ({}),
      onSome: (mechanism) => ({ mechanism }),
    }),
    ...Option.match(text, {
      onNone: () => ({}),
      onSome: (entry) => ({ value: entry }),
    }),
    ...(frames.length === 0 ? {} : { stacktrace: { frames } }),
  }
}

export const normalizeException = (
  exception: Option.Option<Exception>,
  projectRoot: Option.Option<string>,
): Option.Option<Exception> =>
  Option.flatMap(exception, (value) => {
    const values = value.values
      .slice(-MAX_VALUES)
      .map((entry) => normalizeValue(entry, projectRoot))
    return values.length === 0 ? Option.none() : Option.some({ values })
  })
