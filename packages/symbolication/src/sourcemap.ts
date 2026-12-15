import { AnyMap, type TraceMap, originalPositionFor } from "@jridgewell/trace-mapping"
import { Option } from "effect"

import type { BundleEntry, BundleSource, SourceContext } from "./model.ts"

const CONTEXT_LINES = 5

const URL_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//iu

const SYNTHETIC_BASE = "file:///"

const collapseSlashes = (path: string): string => path.replace(/\/{2,}/gu, "/")

export const resolveSource = (mapUrl: string, source: string): string => {
  if (URL_SCHEME.test(source)) return source
  if (URL_SCHEME.test(mapUrl)) return new URL(source, mapUrl).toString()
  const absolute = mapUrl.startsWith("/")
  const base = new URL(absolute ? mapUrl : `/${mapUrl}`, SYNTHETIC_BASE)
  const resolved = new URL(source, base)
  const path = collapseSlashes(resolved.pathname)
  const suffix = `${resolved.search}${resolved.hash}`
  return absolute ? `${path}${suffix}` : `${path.replace(/^\/+/u, "")}${suffix}`
}

export const parseSourcemap = (content: Uint8Array): Option.Option<TraceMap> => {
  try {
    return Option.some(new AnyMap(new TextDecoder("utf-8").decode(content)))
  } catch {
    return Option.none()
  }
}

export type OriginalPosition = {
  readonly source: string
  readonly line: number
  readonly column: number
  readonly name: string | null
}

export const originalPosition = (
  trace: TraceMap,
  mapUrl: string,
  lineno: number,
  colno: number,
): Option.Option<OriginalPosition> => {
  const position = originalPositionFor(trace, { line: lineno, column: Math.max(colno - 1, 0) })
  if (position.source === null) return Option.none()
  return Option.some({
    source: resolveSource(mapUrl, position.source),
    line: position.line,
    column: position.column,
    name: position.name,
  })
}

const linesOf = (text: string): readonly string[] => text.split(/\r?\n/u)

const contextAt = (source: string, line: number): SourceContext => {
  const lines = linesOf(source)
  const index = line - 1
  const context_line = lines[index]
  if (context_line === undefined) return { context_line: "", pre_context: [], post_context: [] }
  return {
    context_line,
    pre_context: lines.slice(Math.max(index - CONTEXT_LINES, 0), index),
    post_context: lines.slice(index + 1, index + 1 + CONTEXT_LINES),
  }
}

export const sourceContent = (
  trace: TraceMap,
  bundle: BundleSource,
  mapUrl: string,
  source: string,
): Option.Option<string> => {
  const index = trace.sources.findIndex(
    (raw) => raw !== null && resolveSource(mapUrl, raw) === source,
  )
  const original = index < 0 ? null : trace.sourcesContent?.[index]
  if (typeof original === "string" && original !== "") return Option.some(original)
  const entry = bundle.entries.find(
    (candidate) => candidate.type === "source" && candidate.url === source,
  )
  if (entry === undefined) return Option.none()
  return Option.map(bundle.read(entry.path), (content) => new TextDecoder("utf-8").decode(content))
}

export const contextOf = (
  trace: TraceMap,
  bundle: BundleSource,
  mapUrl: string,
  position: OriginalPosition,
): Option.Option<SourceContext> =>
  Option.map(sourceContent(trace, bundle, mapUrl, position.source), (content) =>
    contextAt(content, position.line),
  )

export const sourcemapEntryFor = (
  bundle: BundleSource,
  debugId: string,
): Option.Option<BundleEntry> =>
  Option.fromUndefinedOr(
    bundle.entries.find(
      (entry) => entry.type === "source_map" && Option.contains(entry.debugId, debugId),
    ),
  )
