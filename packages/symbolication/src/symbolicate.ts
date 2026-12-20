import type { TraceMap } from "@jridgewell/trace-mapping"
import { Option } from "effect"

import type {
  BundleLookup,
  BundleSource,
  DebugImage,
  Frame,
  SourceContext,
  SymbolicatedFrame,
  SymbolicationIssue,
  SymbolicationIssueCode,
  SymbolicationResult,
} from "./model.ts"
import {
  type OriginalPosition,
  contextOf,
  originalPosition,
  parseSourcemap,
  sourcemapEntryFor,
} from "./sourcemap.ts"

const VENDOR_MARKERS = ["node_modules/", "node:", "<anonymous>", "webpack/bootstrap"]
const EMPTY_CONTEXT: SourceContext = { context_line: "", pre_context: [], post_context: [] }

type Resolution =
  | {
      readonly kind: "resolved"
      readonly bundle: BundleSource
      readonly trace: TraceMap
      readonly mapUrl: string
    }
  | { readonly kind: "bundle_missing" | "sourcemap_missing" | "sourcemap_invalid" }

const resolveUncached = (debugId: string, lookup: BundleLookup): Resolution => {
  const bundle = lookup(debugId)
  if (Option.isNone(bundle)) return { kind: "bundle_missing" }
  const entry = sourcemapEntryFor(bundle.value, debugId)
  if (Option.isNone(entry)) return { kind: "sourcemap_missing" }
  const trace = Option.flatMap(bundle.value.read(entry.value.path), parseSourcemap)
  if (Option.isNone(trace)) return { kind: "sourcemap_invalid" }
  return { kind: "resolved", bundle: bundle.value, trace: trace.value, mapUrl: entry.value.url }
}

const resolveBundle = (
  debugId: string,
  lookup: BundleLookup,
  cache: Map<string, Resolution>,
): Resolution => {
  const cached = cache.get(debugId)
  if (cached !== undefined) return cached
  const resolution = resolveUncached(debugId, lookup)
  cache.set(debugId, resolution)
  return resolution
}

const symbolicatedFrame = (
  frame: Frame,
  position: OriginalPosition,
  context: SourceContext,
): SymbolicatedFrame => {
  const fn = position.name === null || position.name === "" ? frame.function : position.name
  const resolved: SymbolicatedFrame = {
    ...frame,
    filename: position.source,
    abs_path: position.source,
    lineno: position.line,
    colno: position.column + 1,
    in_app: !VENDOR_MARKERS.some((marker) => position.source.includes(marker)),
    ...context,
    symbolicated: true,
  }
  return fn === undefined ? resolved : { ...resolved, function: fn }
}

export const symbolicateStacktrace = (
  frames: readonly Frame[],
  images: readonly DebugImage[],
  lookup: BundleLookup,
): SymbolicationResult => {
  const issues: SymbolicationIssue[] = []
  const cache = new Map<string, Resolution>()

  const resolved = frames.map((frame): Frame | SymbolicatedFrame => {
    const path = frame.abs_path ?? frame.filename
    const fail = (code: SymbolicationIssueCode, debugId?: string) => {
      issues.push({
        code,
        filename: Option.fromUndefinedOr(path),
        debugId: Option.fromUndefinedOr(debugId),
      })
      return frame
    }
    const image = images.find((candidate) => candidate.codeFile === path)
    if (image === undefined) return fail("frame_without_debug_id")
    if (frame.lineno === undefined || frame.colno === undefined) {
      return fail("frame_without_debug_id", image.debugId)
    }
    const resolution = resolveBundle(image.debugId, lookup, cache)
    if (resolution.kind !== "resolved") return fail(resolution.kind, image.debugId)
    const position = originalPosition(
      resolution.trace,
      resolution.mapUrl,
      frame.lineno,
      frame.colno,
    )
    if (Option.isNone(position)) return fail("position_not_found", image.debugId)
    const context = contextOf(
      resolution.trace,
      resolution.bundle,
      resolution.mapUrl,
      position.value,
    )
    if (Option.isNone(context)) fail("source_missing", image.debugId)
    return symbolicatedFrame(
      frame,
      position.value,
      Option.getOrElse(context, () => EMPTY_CONTEXT),
    )
  })

  return { frames: resolved, issues }
}
