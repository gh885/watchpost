import {
  AnyMap,
  type TraceMap,
  type OriginalMapping,
  type SectionedSourceMapInput,
  originalPositionFor,
  sourceContentFor,
} from "@jridgewell/trace-mapping"
import { Option, Result } from "effect"

import type { BundleEntry, BundleSource, SourceContext } from "./model.ts"

const CONTEXT_LINES = 5
const MAX_SOURCEMAP_LINES = 1_000_000
const utf8 = new TextDecoder("utf-8")

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const isSafeNonNegativeInt = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0

const mappedLineCount = (mappings: unknown): Option.Option<number> => {
  if (typeof mappings === "string") {
    let lines = 1
    for (let index = 0; index < mappings.length; index++) {
      if (mappings.charCodeAt(index) === 59) lines++
    }
    return Option.some(lines)
  }
  if (Array.isArray(mappings)) return Option.some(mappings.length)
  return Option.none()
}

const hasValidLayout = (root: unknown): boolean => {
  const validateMap = (candidate: unknown, lineOffset: number, columnOffset: number): boolean => {
    if (!isRecord(candidate) || candidate.version !== 3) return false
    const sections = candidate.sections
    if (sections === undefined) {
      if (!Array.isArray(candidate.sources)) return false
      const lines = mappedLineCount(candidate.mappings)
      return Option.isSome(lines) && lineOffset + lines.value <= MAX_SOURCEMAP_LINES
    }
    if (!Array.isArray(sections)) return false
    return sections.every((section) => {
      if (!isRecord(section) || !isRecord(section.offset)) return false
      const { line, column } = section.offset
      if (!isSafeNonNegativeInt(line) || !isSafeNonNegativeInt(column)) return false
      const nextLine = lineOffset + line
      const nextColumn = columnOffset + column
      if (!Number.isSafeInteger(nextLine) || !Number.isSafeInteger(nextColumn)) return false
      if (nextLine > MAX_SOURCEMAP_LINES) return false
      return validateMap(section.map, nextLine, nextColumn)
    })
  }
  return validateMap(root, 0, 0)
}

const isSectionedSourceMapInput = (value: unknown): value is SectionedSourceMapInput =>
  hasValidLayout(value)

export type SourcemapParseError = "InvalidJson" | "InvalidLayout" | "InvalidMap"

const parseLayout = (root: unknown): Result.Result<SectionedSourceMapInput, SourcemapParseError> =>
  isSectionedSourceMapInput(root) ? Result.succeed(root) : Result.fail("InvalidLayout")

const parseSourcemapJson = (
  content: Uint8Array,
): Result.Result<SectionedSourceMapInput, SourcemapParseError> => {
  let parsed: unknown
  try {
    parsed = JSON.parse(utf8.decode(content))
  } catch {
    return Result.fail("InvalidJson")
  }
  return parseLayout(parsed)
}

export const parseSourcemap = (
  content: Uint8Array,
  mapUrl?: string,
): Result.Result<TraceMap, SourcemapParseError> => {
  const parsed = parseSourcemapJson(content)
  if (Result.isFailure(parsed)) return Result.fail(parsed.failure)
  try {
    return Result.succeed(new AnyMap(parsed.success, mapUrl))
  } catch {
    return Result.fail("InvalidMap")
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
