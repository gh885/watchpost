import type { Contexts } from "@watchpost/interfaces"
import { clean } from "../text.ts"

const MAX_FIELD_LENGTH = 200
const TRACE_ID_PATTERN = /^[0-9a-f]{32}$/u

const cleanField = (value: string | undefined): string | undefined => {
  if (value === undefined) return undefined

  const text = clean(value, MAX_FIELD_LENGTH)
  return text === "" ? undefined : text
}

export const normalizeEnvironment = cleanField

export const normalizeRelease = cleanField

export const normalizePlatform = (platform: string | undefined): string | undefined =>
  cleanField(platform)?.toLowerCase()

export const normalizeContexts = (contexts: Contexts | undefined): Contexts | undefined => {
  const trace = contexts?.trace
  if (trace === undefined) return undefined

  const traceId = trace.trace_id?.toLowerCase()

  return {
    trace: {
      trace_id: traceId !== undefined && TRACE_ID_PATTERN.test(traceId) ? traceId : undefined,
      span_id: trace.span_id,
    },
  }
}
