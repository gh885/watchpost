import type { Contexts } from "@watchpost/events/interfaces"
import { Option } from "effect"

import { clean } from "../text.ts"

const MAX_FIELD_LENGTH = 200
const TRACE_ID_PATTERN = /^[0-9a-f]{32}$/u

const cleanField = (value: Option.Option<string>): Option.Option<string> =>
  Option.flatMap(value, (text) => {
    const cleaned = clean(text, MAX_FIELD_LENGTH)
    return cleaned === "" ? Option.none() : Option.some(cleaned)
  })

export const normalizeEnvironment = cleanField

export const normalizeRelease = cleanField

export const normalizePlatform = (platform: Option.Option<string>): Option.Option<string> =>
  Option.map(cleanField(platform), (text) => text.toLowerCase())

export const normalizeContexts = (contexts: Option.Option<Contexts>): Option.Option<Contexts> =>
  Option.flatMap(contexts, (value) =>
    Option.map(Option.fromUndefinedOr(value.trace), (trace) => {
      const traceId = Option.flatMap(Option.fromUndefinedOr(trace.trace_id), (id) => {
        const lowered = id.toLowerCase()
        return TRACE_ID_PATTERN.test(lowered) ? Option.some(lowered) : Option.none()
      })
      const spanId = Option.fromUndefinedOr(trace.span_id)
      return {
        trace: {
          ...(Option.isSome(traceId) ? { trace_id: traceId.value } : {}),
          ...(Option.isSome(spanId) ? { span_id: spanId.value } : {}),
        },
      }
    }),
  )
