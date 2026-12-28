import {
  AnyMap,
  type TraceMap,
  type OriginalMapping,
  originalPositionFor,
  sourceContentFor,
} from "@jridgewell/trace-mapping"
import { Option } from "effect"

import type { BundleEntry, BundleSource, SourceContext } from "./model.ts"

const CONTEXT_LINES = 5
const utf8 = new TextDecoder("utf-8")

export const parseSourcemap = (content: Uint8Array, mapUrl?: string): Option.Option<TraceMap> => {
  try {
    return Option.some(new AnyMap(utf8.decode(content), mapUrl))
  } catch {
    return Option.none()
  }
}

export type OriginalPosition = Readonly<
  Omit<OriginalMapping, "source"> & {
    source: NonNullable<OriginalMapping["source"]>
  }
>

export const originalPosition = (
  trace: TraceMap,
  lineno: number,
  colno: number,
): Option.Option<OriginalPosition> => {
  if (!Number.isInteger(lineno) || lineno < 1 || !Number.isFinite(colno)) return Option.none()
  try {
    const position = originalPositionFor(trace, {
      line: lineno,
      column: Math.max(Math.trunc(colno) - 1, 0),
    })
    if (
      typeof position.source !== "string" ||
      position.source === "" ||
      typeof position.line !== "number" ||
      !Number.isFinite(position.line) ||
      typeof position.column !== "number" ||
      !Number.isFinite(position.column)
    ) {
      return Option.none()
    }
    return Option.some({
      source: position.source,
      line: position.line,
      column: position.column,
      name: typeof position.name === "string" ? position.name : null,
    })
  } catch {
    return Option.none()
  }
}

const sourceContent = (
  trace: TraceMap,
  bundle: BundleSource,
  source: string,
): Option.Option<string> => {
  let original: string | null
  try {
    original = sourceContentFor(trace, source)
  } catch {
    original = null
  }
  if (typeof original === "string" && original !== "") return Option.some(original)
  const entry = bundle.entries.find((item) => item.type === "source" && item.url === source)
  return entry === undefined
    ? Option.none()
    : Option.map(bundle.read(entry.path), (content) => utf8.decode(content))
}

export const contextOf = (
  trace: TraceMap,
  bundle: BundleSource,
  position: OriginalPosition,
): Option.Option<SourceContext> =>
  Option.map(sourceContent(trace, bundle, position.source), (content) => {
    const lines = content.split(/\r?\n/u)
    const index = position.line - 1
    const context_line = lines[index]
    if (context_line === undefined) return { context_line: "", pre_context: [], post_context: [] }
    return {
      context_line,
      pre_context: lines.slice(Math.max(index - CONTEXT_LINES, 0), index),
      post_context: lines.slice(index + 1, index + 1 + CONTEXT_LINES),
    }
  })

export const sourcemapEntryFor = (
  bundle: BundleSource,
  debugId: string,
): Option.Option<BundleEntry> =>
  Option.fromUndefinedOr(
    bundle.entries.find(
      (entry) => entry.type === "source_map" && Option.contains(entry.debugId, debugId),
    ),
  )
