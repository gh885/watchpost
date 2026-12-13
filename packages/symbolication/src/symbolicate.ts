import type { TraceMap } from "@jridgewell/trace-mapping"
import { Option } from "effect"

import type {
  BundleLookup,
  BundleSource,
  DebugImage,
  Frame,
  SymbolicatedFrame,
  SymbolicationIssue,
  SymbolicationIssueCode,
  SymbolicationResult,
} from "./model.ts"
import { contextOf, originalPosition, parseSourcemap, sourcemapEntryFor } from "./sourcemap.ts"

const VENDOR_MARKERS = ["node_modules/", "node:", "<anonymous>", "webpack/bootstrap"]

const isVendor = (path: string): boolean =>
  VENDOR_MARKERS.some((marker) => path.startsWith(marker) || path.includes(marker))

type ResolutionFailure = "bundle_missing" | "sourcemap_missing" | "sourcemap_invalid"

type Resolution =
  | {
      readonly kind: "resolved"
      readonly bundle: BundleSource
      readonly trace: TraceMap
      readonly mapUrl: string
    }
  | { readonly kind: ResolutionFailure }

const resolveBundle = (
  debugId: string,
  lookup: BundleLookup,
  cache: Map<string, Resolution>,
): Resolution => {
  const cached = cache.get(debugId)
  if (cached !== undefined) return cached
  const resolution: Resolution = Option.match(lookup(debugId), {
    onNone: () => ({ kind: "bundle_missing" }),
    onSome: (bundle) =>
      Option.match(sourcemapEntryFor(bundle, debugId), {
        onNone: () => ({ kind: "sourcemap_missing" }),
        onSome: (entry) =>
          Option.match(Option.flatMap(bundle.read(entry.path), parseSourcemap), {
            onNone: () => ({ kind: "sourcemap_invalid" }),
            onSome: (trace) => ({ kind: "resolved", bundle, trace, mapUrl: entry.url }),
          }),
      }),
  })
  cache.set(debugId, resolution)
  return resolution
}

const framePath = (frame: Frame): string | undefined => frame.abs_path ?? frame.filename

const issue = (
  code: SymbolicationIssueCode,
  path: string | undefined,
  debugId: string | undefined,
): SymbolicationIssue => ({
  code,
  filename: Option.fromUndefinedOr(path),
  debugId: Option.fromUndefinedOr(debugId),
})

const functionOf = (frame: Frame, name: string | null) => {
  const resolved = name === null || name === "" ? frame.function : name
  return resolved === undefined ? {} : { function: resolved }
}

const symbolicatedFrame = (
  frame: Frame,
  source: string,
  name: string | null,
  lineno: number,
  colno: number,
): SymbolicatedFrame => ({
  filename: source,
  abs_path: source,
  ...functionOf(frame, name),
  lineno,
  colno,
  in_app: !isVendor(source),
  context_line: "",
  pre_context: [],
  post_context: [],
  symbolicated: true,
})

export const symbolicateStacktrace = (
  frames: readonly Frame[],
  images: readonly DebugImage[],
  lookup: BundleLookup,
): SymbolicationResult => {
  const issues: SymbolicationIssue[] = []
  const cache = new Map<string, Resolution>()

  const resolved = frames.map((frame): Frame | SymbolicatedFrame => {
    const path = framePath(frame)
    const image = images.find((candidate) => candidate.codeFile === path)
    if (image === undefined) {
      issues.push(issue("frame_without_debug_id", path, undefined))
      return frame
    }
    if (frame.lineno === undefined || frame.colno === undefined) {
      issues.push(issue("frame_without_debug_id", path, image.debugId))
      return frame
    }
    const resolution = resolveBundle(image.debugId, lookup, cache)
    if (resolution.kind !== "resolved") {
      issues.push(issue(resolution.kind, path, image.debugId))
      return frame
    }
    const position = originalPosition(
      resolution.trace,
      resolution.mapUrl,
      frame.lineno,
      frame.colno,
    )
    if (Option.isNone(position)) {
      issues.push(issue("position_not_found", path, image.debugId))
      return frame
    }
    const base = symbolicatedFrame(
      frame,
      position.value.source,
      position.value.name,
      position.value.line,
      position.value.column + 1,
    )
    const context = contextOf(
      resolution.trace,
      resolution.bundle,
      resolution.mapUrl,
      position.value,
    )
    if (Option.isNone(context)) {
      issues.push(issue("source_missing", path, image.debugId))
      return base
    }
    return {
      ...base,
      context_line: context.value.context_line,
      pre_context: context.value.pre_context,
      post_context: context.value.post_context,
    }
  })

  return { frames: resolved, issues }
}
