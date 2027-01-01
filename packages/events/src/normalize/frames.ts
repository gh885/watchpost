import { Option, Predicate, Struct } from "effect"

import type { Frame } from "../model.ts"
import { scrubEvent } from "./scrub/scrub.ts"
import { cleanNonEmpty, clip, sanitize } from "./text.ts"

const MAX_FRAMES = 100
const CONTEXT_LINE_LENGTH = 256
const MAX_CONTEXT_LINES = 5
export const VENDOR_MARKERS = [
  "node_modules/",
  "node:",
  "webpack/bootstrap",
  "<anonymous>",
] as const

const scrubVars = (vars: Readonly<Record<string, unknown>>): Record<string, unknown> => {
  const scrubbed = scrubEvent({ vars }).vars
  return Predicate.isObject(scrubbed) ? scrubbed : {}
}

const trimRoot = (path: string, projectRoot: string): string => {
  const root = projectRoot.replaceAll("\\", "/").replace(/\/+$/u, "")
  return root !== "" && path.startsWith(`${root}/`) ? path.slice(root.length + 1) : path
}

export const normalizeFramePath = (
  path: Option.Option<string>,
  projectRoot: Option.Option<string>,
): Option.Option<string> =>
  Option.filter(
    Option.map(path, (value) => {
      const slashed = value.replaceAll("\\", "/").replace(/^file:\/\//u, "")
      return Option.isSome(projectRoot) ? trimRoot(slashed, projectRoot.value) : slashed
    }),
    (value) => value !== "",
  )

const cleanLines = (lines: readonly string[]): readonly string[] =>
  lines.slice(0, MAX_CONTEXT_LINES).map((line) => clip(line, CONTEXT_LINE_LENGTH))

const normalizeFrame = (frame: Frame, projectRoot: Option.Option<string>): Frame => {
  const filename = normalizeFramePath(Option.fromUndefinedOr(frame.filename), projectRoot)
  const absPath = normalizeFramePath(Option.fromUndefinedOr(frame.abs_path), projectRoot)
  const normalized: Struct.Mutable<Frame> = Struct.pick(frame, ["in_app", "symbolicated"])
  if (Option.isSome(filename)) normalized.filename = filename.value
  if (Option.isSome(absPath)) normalized.abs_path = absPath.value
  const location = normalized.filename ?? normalized.abs_path
  if (location !== undefined && VENDOR_MARKERS.some((marker) => location.includes(marker))) {
    normalized.in_app = false
  }
  for (const key of ["function", "raw_function"] as const) {
    const name = frame[key]
    if (name === undefined) continue
    const cleaned = sanitize(name)
    if (cleaned !== "" && cleaned !== "?") normalized[key] = cleaned
  }
  for (const key of ["module", "package", "platform"] as const) {
    const text = cleanNonEmpty(frame[key])
    if (Option.isSome(text)) normalized[key] = text.value
  }
  if (frame.lineno !== undefined && frame.lineno > 0) normalized.lineno = frame.lineno
  if (frame.colno !== undefined && frame.colno >= 0) normalized.colno = frame.colno
  if (frame.vars !== undefined) normalized.vars = scrubVars(frame.vars)
  if (frame.context_line !== undefined)
    normalized.context_line = clip(frame.context_line, CONTEXT_LINE_LENGTH)
  if (frame.pre_context !== undefined) normalized.pre_context = cleanLines(frame.pre_context)
  if (frame.post_context !== undefined) normalized.post_context = cleanLines(frame.post_context)
  return normalized
}

export const normalizeFrames = (
  frames: readonly Frame[],
  projectRoot: Option.Option<string>,
): readonly Frame[] =>
  frames
    .slice(-MAX_FRAMES)
    .map((frame) => normalizeFrame(frame, projectRoot))
    .filter((frame) => frame.filename !== undefined || frame.abs_path !== undefined)
