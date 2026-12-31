import { type TraceMap, isIgnored } from "@jridgewell/trace-mapping"
import { VENDOR_MARKERS } from "@watchpost/events"
import { Option, Result } from "effect"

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

const EMPTY_CONTEXT: SourceContext = { context_line: "", pre_context: [], post_context: [] }

export type BundleResolution =
  | {
      readonly kind: "resolved"
      readonly bundle: BundleSource
      readonly trace: TraceMap
    }
  | { readonly kind: "bundle_missing" | "sourcemap_missing" | "sourcemap_invalid" }

export const resolveSourcemap = (
  debugId: string,
  bundle: Option.Option<BundleSource>,
): BundleResolution => {
  if (Option.isNone(bundle)) return { kind: "bundle_missing" }
  const entry = sourcemapEntryFor(bundle.value, debugId)
  if (Option.isNone(entry)) return { kind: "sourcemap_missing" }
  const content = Option.getOrUndefined(bundle.value.read(entry.value.path))
  if (content === undefined) return { kind: "sourcemap_invalid" }
  const trace = parseSourcemap(content, entry.value.url)
  if (Result.isFailure(trace)) return { kind: "sourcemap_invalid" }
  return { kind: "resolved", bundle: bundle.value, trace: trace.success }
}

const isInApp = (trace: TraceMap, source: string): boolean =>
  !isIgnored(trace, source) && !VENDOR_MARKERS.some((marker) => source.includes(marker))

const symbolicatedFrame = (
  frame: Frame,
  trace: TraceMap,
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
    in_app: isInApp(trace, position.source),
    ...context,
    symbolicated: true,
  }
  return fn === undefined ? resolved : { ...resolved, function: fn }
}

export const symbolicateStacktraceWith = (
  frames: readonly Frame[],
  images: readonly DebugImage[],
  resolve: (debugId: string) => BundleResolution,
): SymbolicationResult => {
  const issues: SymbolicationIssue[] = []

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
    const resolution = resolve(image.debugId)
    if (resolution.kind !== "resolved") return fail(resolution.kind, image.debugId)
    const position = originalPosition(resolution.trace, frame.lineno, frame.colno)
    if (Option.isNone(position)) return fail("position_not_found", image.debugId)
    const context = contextOf(resolution.trace, resolution.bundle, position.value)
    if (Option.isNone(context)) fail("source_missing", image.debugId)
    return symbolicatedFrame(
      frame,
      resolution.trace,
      position.value,
      Option.getOrElse(context, () => EMPTY_CONTEXT),
    )
  })

  return { frames: resolved, issues }
}

export const symbolicateStacktrace = (
  frames: readonly Frame[],
  images: readonly DebugImage[],
  lookup: BundleLookup,
): SymbolicationResult => {
  const cache = new Map<string, BundleResolution>()
  return symbolicateStacktraceWith(frames, images, (debugId) => {
    const cached = cache.get(debugId)
    if (cached !== undefined) return cached
    const resolution = resolveSourcemap(debugId, lookup(debugId))
    cache.set(debugId, resolution)
    return resolution
  })
}
