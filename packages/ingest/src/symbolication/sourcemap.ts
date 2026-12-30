import {
  AnyMap,
  type TraceMap,
  type OriginalMapping,
  type SectionedSourceMapInput,
  type SourceMapSegment,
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

const isArray = (value: unknown): value is readonly unknown[] => Array.isArray(value)

const isSafeNonNegativeInt = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0

const isSafeNonNegativeNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0

const parseNullableStrings = (
  value: unknown,
): Result.Result<(string | null)[], "InvalidLayout"> => {
  if (!isArray(value)) return Result.fail("InvalidLayout")
  const parsed: (string | null)[] = []
  for (const item of value) {
    if (typeof item !== "string" && item !== null) return Result.fail("InvalidLayout")
    parsed.push(item)
  }
  return Result.succeed(parsed)
}

const parseStrings = (value: unknown): Result.Result<string[], "InvalidLayout"> => {
  if (value === undefined) return Result.succeed([])
  if (!isArray(value)) return Result.fail("InvalidLayout")
  const parsed: string[] = []
  for (const item of value) {
    if (typeof item !== "string") return Result.fail("InvalidLayout")
    parsed.push(item)
  }
  return Result.succeed(parsed)
}

const parseNumbers = (value: unknown): Result.Result<number[] | undefined, "InvalidLayout"> => {
  if (value === undefined) return Result.succeed(undefined)
  if (!isArray(value)) return Result.fail("InvalidLayout")
  const parsed: number[] = []
  for (const item of value) {
    if (typeof item !== "number" || !Number.isFinite(item)) return Result.fail("InvalidLayout")
    parsed.push(item)
  }
  return Result.succeed(parsed)
}

const parseSegment = (raw: unknown): SourceMapSegment | undefined => {
  if (!isArray(raw)) return undefined
  const [a, b, c, d, e] = raw
  if (!isSafeNonNegativeNumber(a)) return undefined
  if (raw.length === 1) return [a]
  if (
    raw.length === 4 &&
    isSafeNonNegativeNumber(b) &&
    isSafeNonNegativeNumber(c) &&
    isSafeNonNegativeNumber(d)
  ) {
    return [a, b, c, d]
  }
  if (
    raw.length === 5 &&
    isSafeNonNegativeNumber(b) &&
    isSafeNonNegativeNumber(c) &&
    isSafeNonNegativeNumber(d) &&
    isSafeNonNegativeNumber(e)
  ) {
    return [a, b, c, d, e]
  }
  return undefined
}

type ParsedMappings = {
  readonly data: string | SourceMapSegment[][]
  readonly lines: number
}

const parseMappings = (
  mappings: unknown,
): Result.Result<ParsedMappings, "InvalidLayout" | "InvalidMap"> => {
  if (typeof mappings === "string") {
    let lines = 1
    for (let index = 0; index < mappings.length; index++) {
      if (mappings.charCodeAt(index) === 59) lines++
    }
    return Result.succeed({ data: mappings, lines })
  }
  if (!isArray(mappings)) return Result.fail("InvalidLayout")
  const parsedLines: SourceMapSegment[][] = []
  for (const rawLine of mappings) {
    if (!isArray(rawLine)) return Result.fail("InvalidLayout")
    const parsedLine: SourceMapSegment[] = []
    for (const rawSegment of rawLine) {
      const segment = parseSegment(rawSegment)
      if (segment === undefined) return Result.fail("InvalidMap")
      parsedLine.push(segment)
    }
    parsedLines.push(parsedLine)
  }
  return Result.succeed({ data: parsedLines, lines: parsedLines.length })
}

export type SourcemapParseError = "InvalidJson" | "InvalidLayout" | "InvalidMap"

const parsePlainMap = (
  candidate: Record<string, unknown>,
  lineOffset: number,
): Result.Result<SectionedSourceMapInput, SourcemapParseError> => {
  const sources = parseNullableStrings(candidate.sources)
  if (Result.isFailure(sources)) return Result.fail(sources.failure)
  const names = parseStrings(candidate.names)
  if (Result.isFailure(names)) return Result.fail(names.failure)
  const mappings = parseMappings(candidate.mappings)
  if (Result.isFailure(mappings)) return Result.fail(mappings.failure)
  if (lineOffset + mappings.success.lines > MAX_SOURCEMAP_LINES) {
    return Result.fail("InvalidLayout")
  }
  const sourcesContent =
    candidate.sourcesContent === undefined
      ? Result.succeed(undefined)
      : parseNullableStrings(candidate.sourcesContent)
  if (Result.isFailure(sourcesContent)) return Result.fail(sourcesContent.failure)
  const ignoreList = parseNumbers(candidate.ignoreList)
  if (Result.isFailure(ignoreList)) return Result.fail(ignoreList.failure)
  const googleIgnoreList = parseNumbers(candidate.x_google_ignoreList)
  if (Result.isFailure(googleIgnoreList)) return Result.fail(googleIgnoreList.failure)
  const file =
    typeof candidate.file === "string" || candidate.file === null ? candidate.file : undefined
  const sourceRoot = typeof candidate.sourceRoot === "string" ? candidate.sourceRoot : undefined
  const base = {
    version: 3 as const,
    names: names.success,
    sources: sources.success,
    ...(file !== undefined ? { file } : {}),
    ...(sourceRoot !== undefined ? { sourceRoot } : {}),
    ...(sourcesContent.success !== undefined ? { sourcesContent: sourcesContent.success } : {}),
    ...(ignoreList.success !== undefined ? { ignoreList: ignoreList.success } : {}),
    ...(googleIgnoreList.success !== undefined
      ? { x_google_ignoreList: googleIgnoreList.success }
      : {}),
  }
  if (typeof mappings.success.data === "string") {
    return Result.succeed({ ...base, mappings: mappings.success.data })
  }
  return Result.succeed({ ...base, mappings: mappings.success.data })
}

const parseSectionedMap = (
  candidate: Record<string, unknown>,
  lineOffset: number,
  columnOffset: number,
): Result.Result<SectionedSourceMapInput, SourcemapParseError> => {
  if (!isArray(candidate.sections)) return Result.fail("InvalidLayout")
  const sections: {
    readonly offset: { readonly line: number; readonly column: number }
    readonly map: SectionedSourceMapInput
  }[] = []
  for (const rawSection of candidate.sections) {
    if (!isRecord(rawSection) || !isRecord(rawSection.offset)) {
      return Result.fail("InvalidLayout")
    }
    const { line, column } = rawSection.offset
    if (!isSafeNonNegativeInt(line) || !isSafeNonNegativeInt(column)) {
      return Result.fail("InvalidLayout")
    }
    const nextLine = lineOffset + line
    const nextColumn = columnOffset + column
    if (!Number.isSafeInteger(nextLine) || !Number.isSafeInteger(nextColumn)) {
      return Result.fail("InvalidLayout")
    }
    if (nextLine > MAX_SOURCEMAP_LINES) return Result.fail("InvalidLayout")
    const map = parseLayout(rawSection.map, nextLine, nextColumn)
    if (Result.isFailure(map)) return Result.fail(map.failure)
    sections.push({ offset: { line, column }, map: map.success })
  }
  const file =
    typeof candidate.file === "string" || candidate.file === null ? candidate.file : undefined
  return Result.succeed({
    version: 3,
    sections,
    ...(file !== undefined ? { file } : {}),
  })
}

const parseLayout = (
  root: unknown,
  lineOffset: number,
  columnOffset: number,
): Result.Result<SectionedSourceMapInput, SourcemapParseError> => {
  if (!isRecord(root) || root.version !== 3) return Result.fail("InvalidLayout")
  if (root.sections === undefined) return parsePlainMap(root, lineOffset)
  return parseSectionedMap(root, lineOffset, columnOffset)
}

const parseSourcemapJson = (
  content: Uint8Array,
): Result.Result<SectionedSourceMapInput, SourcemapParseError> => {
  let parsed: unknown
  try {
    parsed = JSON.parse(utf8.decode(content))
  } catch {
    return Result.fail("InvalidJson")
  }
  return parseLayout(parsed, 0, 0)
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
